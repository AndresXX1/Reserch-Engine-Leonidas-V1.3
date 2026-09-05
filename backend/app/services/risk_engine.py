"""
Motor de riesgo.

Convierte cada evento/señal en una operación simulada (entrada, SL, TP,
costos) y evalúa el resultado en R-múltiplos, en vez de medir solo "cuánto
se movió el precio". Responde a una pregunta distinta y más relevante que
el research engine base: no "¿qué pasó después de la señal?", sino
"¿hubiera sido operable esto bajo un modelo de riesgo real?".

Decisiones de diseño (acordadas antes de programar esto):

1. MISMA ENTRADA PARA TODOS LOS HORIZONTES. Se simula un solo camino de
   precio por evento (entra en open[t+1], como en research_engine); en
   cada horizonte pedido se reporta el estado de ESA MISMA operación en
   ese punto — cerrada por SL/TP si ya se activó antes, o marcada a
   mercado si sigue abierta. No son operaciones distintas por horizonte.

2. CONFLICTO SL/TP EN LA MISMA VELA. Sin datos de tick no hay forma de
   saber cuál se tocó primero dentro de la vela. Se asume el escenario
   conservador: se ejecuta el SL. Esto puede subestimar el resultado real
   (a favor de no engañarse), nunca sobreestimarlo.

3. SEÑALES DETECTADAS vs OPERACIONES EJECUTADAS. Por default, una señal
   nueva no abre una operación si la anterior todavía sigue abierta
   (allow_overlapping_trades=False) — evita inflar la muestra con
   operaciones superpuestas sobre el mismo capital.

4. TODO EN R, NO EN % NI EN MONEDA. R = múltiplo del riesgo definido por
   la distancia al stop loss. Evita tener que modelar tamaño de
   lote/valor de pip por instrumento (varía mucho entre forex/CFDs/
   índices) y es el estándar de la industria para comparar sistemas.

5. SIN STOP LOSS NO HAY R. Si sl_mode="none", no hay unidad de riesgo
   definida — esos casos se excluyen de las métricas de riesgo (quedan
   cubiertos igual por los outcomes en % de research_engine).
"""
from typing import List, Dict, Any, Optional
import numpy as np
import pandas as pd


def _distance(mode: str, value: float, entry_price: float, atr_at_entry: Optional[float]) -> Optional[float]:
    if mode == "none":
        return None
    if mode == "pct":
        return entry_price * (value / 100)
    if mode == "atr":
        if atr_at_entry is None or (isinstance(atr_at_entry, float) and np.isnan(atr_at_entry)):
            return None
        return atr_at_entry * value
    return None


def simulate_trades(df: pd.DataFrame, positions: List[int], max_horizon: int,
                     direction: str, risk_config: Dict[str, Any],
                     asset_point: Optional[float] = None) -> Dict[str, Any]:
    """
    Simula, en orden cronológico, una operación por cada evento —
    salteando los que caerían mientras la anterior sigue abierta (salvo
    allow_overlapping_trades=True).

    Devuelve {"trades": [...], "signals_detected": N, "trades_executed": M,
    "skipped_no_sl": K} — separando explícitamente señales de operaciones,
    como se definió.
    """
    sl_mode = risk_config.get("sl_mode", "atr")
    sl_value = risk_config.get("sl_value", 1.5)
    tp_mode = risk_config.get("tp_mode", "atr")
    tp_value = risk_config.get("tp_value", 2.0)
    use_spread = risk_config.get("use_spread", True)
    commission_pct = risk_config.get("commission_pct", 0.0) / 100
    slippage_pct = risk_config.get("slippage_pct", 0.0) / 100
    allow_overlap = risk_config.get("allow_overlapping_trades", False)

    sign = 1 if direction == "long" else -1
    n = len(df)
    trades = []
    blocked_until = -1
    skipped_no_sl = 0

    for pos in positions:
        entry_pos = pos + 1
        if entry_pos >= n:
            continue
        if not allow_overlap and entry_pos <= blocked_until:
            continue

        entry_price_raw = float(df["open"].iloc[entry_pos])
        atr_at_entry = float(df["atr_14"].iloc[pos]) if "atr_14" in df.columns else None

        sl_dist = _distance(sl_mode, sl_value, entry_price_raw, atr_at_entry)
        tp_dist = _distance(tp_mode, tp_value, entry_price_raw, atr_at_entry)

        if sl_dist is None or sl_dist <= 0:
            skipped_no_sl += 1
            continue

        # Costo de entrada: la mitad del spread + slippage + comisión,
        # empujando el precio de entrada en contra de la dirección elegida.
        spread_price = 0.0
        if use_spread and asset_point and "spread" in df.columns:
            spread_points = df["spread"].iloc[entry_pos]
            if pd.notna(spread_points):
                spread_price = float(spread_points) * asset_point

        half_cost = spread_price / 2 + entry_price_raw * (slippage_pct + commission_pct) / 2
        entry_price = entry_price_raw + sign * half_cost

        sl_price = entry_price - sign * sl_dist
        tp_price = (entry_price + sign * tp_dist) if tp_dist else None
        risk_distance = abs(entry_price - sl_price)
        if risk_distance <= 0:
            skipped_no_sl += 1
            continue

        max_check_pos = min(entry_pos + max_horizon, n - 1)

        horizon_r, horizon_mfe, horizon_mae = {}, {}, {}
        running_mfe, running_mae = 0.0, 0.0
        exit_pos, exit_price, exit_reason = None, None, None

        for i in range(entry_pos, max_check_pos + 1):
            high_i, low_i, close_i = float(df["high"].iloc[i]), float(df["low"].iloc[i]), float(df["close"].iloc[i])
            offset = i - entry_pos + 1

            fav_price = high_i if direction == "long" else low_i
            adv_price = low_i if direction == "long" else high_i
            r_fav = sign * (fav_price - entry_price) / risk_distance
            r_adv = sign * (adv_price - entry_price) / risk_distance
            running_mfe = max(running_mfe, r_fav)
            running_mae = min(running_mae, r_adv)
            horizon_mfe[offset] = round(running_mfe, 4)
            horizon_mae[offset] = round(running_mae, 4)

            hit_sl = (low_i <= sl_price) if direction == "long" else (high_i >= sl_price)
            hit_tp = (tp_price is not None) and (
                (high_i >= tp_price) if direction == "long" else (low_i <= tp_price)
            )

            if hit_sl:  # prioridad SL en conflicto de misma vela (ver decisión #2)
                closed, close_price, reason = True, sl_price, "sl"
            elif hit_tp:
                closed, close_price, reason = True, tp_price, "tp"
            else:
                closed, close_price, reason = False, close_i, None

            if closed:
                realized_price = close_price - sign * half_cost  # se paga la otra mitad del costo al salir
                r_now = sign * (realized_price - entry_price) / risk_distance
            else:
                r_now = sign * (close_price - entry_price) / risk_distance  # marca a mercado, sin costo de salida (no realizado)

            horizon_r[offset] = round(r_now, 4)

            if closed:
                exit_pos, exit_price, exit_reason = i, realized_price, reason
                break

        if exit_pos is None:
            exit_pos = max_check_pos
            close_price = float(df["close"].iloc[exit_pos])
            exit_price = close_price - sign * half_cost
            exit_reason = "time"

        final_r = sign * (exit_price - entry_price) / risk_distance

        trades.append({
            "entry_pos": entry_pos,
            "exit_pos": exit_pos,
            "timestamp": str(df.index[entry_pos]),
            "entry_price": round(entry_price, 6),
            "exit_price": round(float(exit_price), 6),
            "sl_price": round(sl_price, 6),
            "tp_price": round(tp_price, 6) if tp_price else None,
            "exit_reason": exit_reason,
            "r_multiple": round(float(final_r), 4),
            "horizon_r": horizon_r,
            "horizon_mfe": horizon_mfe,
            "horizon_mae": horizon_mae,
        })

        blocked_until = exit_pos

    return {
        "trades": trades,
        "signals_detected": len(positions),
        "trades_executed": len(trades),
        "skipped_no_sl": skipped_no_sl,
        "skipped_overlap": len(positions) - len(trades) - skipped_no_sl,
    }


def compute_risk_metrics(trades: List[Dict[str, Any]], horizon: int,
                          initial_capital: float, risk_pct: float) -> Dict[str, Any]:
    """
    Métricas agregadas para un horizonte puntual: para cada trade toma el R
    "a esa altura" (si ya cerró antes de este horizonte, usa el R final ya
    resuelto; si no, el R marcado a mercado en ese punto), y calcula
    win rate, expectancy, profit factor, curva de capital, drawdown y
    racha de pérdidas — en orden cronológico, como los vería un trader real.
    """
    r_values, mfe_values, mae_values = [], [], []
    exit_reasons = {"sl": 0, "tp": 0, "time": 0}

    for t in trades:
        r = t["horizon_r"].get(horizon, t["r_multiple"])
        r_values.append(r)
        mfe_values.append(t["horizon_mfe"].get(horizon, t["horizon_mfe"].get(max(t["horizon_mfe"]), 0) if t["horizon_mfe"] else 0))
        mae_values.append(t["horizon_mae"].get(horizon, t["horizon_mae"].get(max(t["horizon_mae"]), 0) if t["horizon_mae"] else 0))
        if t["exit_pos"] - t["entry_pos"] + 1 <= horizon:
            exit_reasons[t["exit_reason"]] = exit_reasons.get(t["exit_reason"], 0) + 1

    if not r_values:
        return {"trades": 0}

    r_arr = np.array(r_values)
    wins = r_arr[r_arr > 0]
    losses = r_arr[r_arr <= 0]

    win_rate = len(wins) / len(r_arr) * 100
    expectancy = float(r_arr.mean())
    loss_sum = abs(losses.sum())
    profit_factor = float(wins.sum() / loss_sum) if loss_sum > 0 else None

    capital = initial_capital
    curve = [capital]
    for r in r_values:
        capital = capital + capital * (risk_pct / 100) * r
        curve.append(capital)
    curve_arr = np.array(curve)
    running_max = np.maximum.accumulate(curve_arr)
    drawdown_pct = (curve_arr - running_max) / running_max * 100
    max_dd_pct = float(drawdown_pct.min())

    losing_streak, current_streak = 0, 0
    for r in r_values:
        if r <= 0:
            current_streak += 1
            losing_streak = max(losing_streak, current_streak)
        else:
            current_streak = 0

    return {
        "trades": len(r_values),
        "win_rate": round(win_rate, 2),
        "expectancy_r": round(expectancy, 4),
        "profit_factor": round(profit_factor, 3) if profit_factor is not None else None,
        "avg_win_r": round(float(wins.mean()), 4) if len(wins) else None,
        "avg_loss_r": round(float(losses.mean()), 4) if len(losses) else None,
        "best_r": round(float(r_arr.max()), 4),
        "worst_r": round(float(r_arr.min()), 4),
        "avg_mfe_r": round(float(np.mean(mfe_values)), 4) if mfe_values else None,
        "avg_mae_r": round(float(np.mean(mae_values)), 4) if mae_values else None,
        "max_drawdown_pct": round(max_dd_pct, 2),
        "max_losing_streak": losing_streak,
        "final_capital": round(float(curve[-1]), 2),
        "capital_curve": [round(float(c), 2) for c in curve],
        "exit_reasons": exit_reasons,
    }


def run_risk_model(df: pd.DataFrame, positions: List[int], horizons: List[int],
                    risk_config: Dict[str, Any], asset_point: Optional[float] = None) -> Dict[str, Any]:
    """
    Orquesta la simulación + métricas para uno o ambos lados
    (direction="both" corre long y short por separado sobre las mismas
    señales — sirve como chequeo extra: si "ambas direcciones" dan
    resultado positivo, es señal de que el edge medido puede ser en
    realidad el drift general del activo en el período, no algo propio
    de la condición direccional).
    """
    direction = risk_config.get("direction", "long")
    max_horizon = max(horizons) if horizons else 20
    directions_to_run = ["long", "short"] if direction == "both" else [direction]

    result = {}
    for d in directions_to_run:
        sim = simulate_trades(df, positions, max_horizon, d, risk_config, asset_point)
        by_horizon = {
            f"+{h}": compute_risk_metrics(sim["trades"], h, risk_config.get("initial_capital", 10000),
                                           risk_config.get("risk_per_trade_pct", 1.0))
            for h in horizons
        }
        result[d] = {
            "signals_detected": sim["signals_detected"],
            "trades_executed": sim["trades_executed"],
            "skipped_no_sl": sim["skipped_no_sl"],
            "skipped_overlap": sim["skipped_overlap"],
            "by_horizon": by_horizon,
        }

    return result
