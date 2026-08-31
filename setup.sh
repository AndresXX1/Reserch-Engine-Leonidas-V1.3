#!/bin/bash
set -e

echo ""
echo "╔══════════════════════════════════════╗"
echo "║   LEONIDAS Research Engine v1.0      ║"
echo "║   Setup & Launch                     ║"
echo "╚══════════════════════════════════════╝"
echo ""

# ── PostgreSQL
echo "▶ Verificando PostgreSQL..."
if ! command -v psql &> /dev/null; then
  echo "  Instalando PostgreSQL..."
  sudo apt-get update -q && sudo apt-get install -y postgresql postgresql-contrib
fi

echo "  Iniciando servicio..."
sudo service postgresql start 2>/dev/null || sudo systemctl start postgresql

echo "  Creando usuario y base de datos..."
sudo -u postgres psql -c "CREATE USER leonidas WITH PASSWORD 'password';" 2>/dev/null || true
sudo -u postgres psql -c "CREATE DATABASE leonidas_db OWNER leonidas;" 2>/dev/null || true
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE leonidas_db TO leonidas;" 2>/dev/null || true

echo "  ✓ Base de datos lista"

# ── Backend
echo ""
echo "▶ Configurando backend Python..."
cd backend

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "  ✓ .env creado"
fi

if [ ! -d "venv" ]; then
  echo "  Creando entorno virtual..."
  python3 -m venv venv
fi

source venv/bin/activate
echo "  Instalando dependencias..."
pip install -r requirements.txt -q

echo "  ✓ Backend listo"
cd ..

# ── Frontend
echo ""
echo "▶ Configurando frontend React..."
cd frontend
if [ ! -d "node_modules" ]; then
  echo "  Instalando dependencias npm..."
  npm install
fi
echo "  ✓ Frontend listo"
cd ..

echo ""
echo "╔══════════════════════════════════════╗"
echo "║   Todo listo. Para iniciar:          ║"
echo "║                                      ║"
echo "║   Terminal 1: ./run_backend.sh       ║"
echo "║   Terminal 2: ./run_frontend.sh      ║"
echo "║                                      ║"
echo "║   Frontend: http://localhost:5173    ║"
echo "║   API docs: http://localhost:8000/docs║"
echo "╚══════════════════════════════════════╝"
echo ""
