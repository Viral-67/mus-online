@echo off
title Mus Online - Servidor
cd /d "%~dp0"

echo ============================================
echo   MUS ONLINE - Arrancando el servidor...
echo ============================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] No se ha encontrado Node.js instalado en este ordenador.
    echo.
    echo Descargalo gratis desde: https://nodejs.org
    echo ^(elige la version "LTS"^) e instalalo, luego vuelve a hacer doble clic en este archivo.
    echo.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo Primera vez ejecutando esto: instalando lo necesario, un momento...
    call npm install
    echo.
)

echo Servidor arrancando en http://localhost:3000
echo.
echo NO CIERRES ESTA VENTANA mientras esteis jugando.
echo Para los demas jugadores en tu misma red/wifi, que abran esta misma direccion
echo pero cambiando "localhost" por la IP de este ordenador.
echo.

start "" http://localhost:3000
node server\index.js

pause
