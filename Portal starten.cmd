@echo off
setlocal
cd /d "%~dp0"
if exist "%LOCALAPPDATA%\Docker\resources\bin\docker.exe" set "PATH=%LOCALAPPDATA%\Docker\resources\bin;%PATH%"
if exist "%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin\docker.exe" set "PATH=%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin;%PATH%"
if exist "%ProgramFiles%\Docker\Docker\resources\bin\docker.exe" set "PATH=%ProgramFiles%\Docker\Docker\resources\bin;%PATH%"
where docker.exe >nul 2>nul
if errorlevel 1 (
  echo Bitte zuerst Docker Desktop installieren und danach dieses Fenster erneut oeffnen.
  goto :problem
)
if not exist ".env" (
  echo Das Datenbankpasswort fehlt. Bitte die Einrichtung in README.md beachten.
  goto :problem
)
echo Das Wettkampfportal wird gestartet. Beim ersten Mal kann das einige Minuten dauern.
docker info >nul 2>nul
if errorlevel 1 (
  echo Docker Desktop wird gestartet. Bitte auf Meldungen von Docker achten.
  docker desktop start --timeout 180
  if errorlevel 1 goto :problem
)
docker compose up --build --wait --wait-timeout 180
if errorlevel 1 goto :problem
for /f "tokens=2 delims=:" %%P in ('docker compose port web 8080') do (
  start "" "http://127.0.0.1:%%P/"
  exit /b 0
)
:problem
echo Das Portal konnte nicht gestartet werden. Bitte die Meldung oben pruefen.
pause
exit /b 1
