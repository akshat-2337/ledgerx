@echo off
rem LedgerX CLI launcher for Windows cmd. Put this folder on PATH, or run: npm link
node --disable-warning=ExperimentalWarning "%~dp0cli\ledgerx.mjs" %*
