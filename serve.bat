@echo off
rem Deezi Street Radar - double-click to run on Windows
powershell -ExecutionPolicy Bypass -File "%~dp0serve.ps1" %*
