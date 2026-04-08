@echo off
echo Starting Build-a-River...

:: Get the full path to index.html in this folder
SET FILEPATH=%~dp0index.html

:: Try Chrome with local file access enabled (no server needed)
IF EXIST "C:\Program Files\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --allow-file-access-from-files --disable-web-security --user-data-dir="%TEMP%\chrome-river" "%FILEPATH%"
    goto done
)

IF EXIST "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" --allow-file-access-from-files --disable-web-security --user-data-dir="%TEMP%\chrome-river" "%FILEPATH%"
    goto done
)

:: Try Edge as fallback
IF EXIST "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --allow-file-access-from-files --disable-web-security --user-data-dir="%TEMP%\edge-river" "%FILEPATH%"
    goto done
)

IF EXIST "C:\Program Files\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files\Microsoft\Edge\Application\msedge.exe" --allow-file-access-from-files --disable-web-security --user-data-dir="%TEMP%\edge-river" "%FILEPATH%"
    goto done
)

echo Could not find Chrome or Edge. Please open index.html manually in your browser.
pause

:done
echo Launched! You can close this window.
timeout /t 3 /nobreak >nul
