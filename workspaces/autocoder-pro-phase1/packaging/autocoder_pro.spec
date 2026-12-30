# PyInstaller build spec: pyinstaller packaging/autocoder_pro.spec
block_cipher = None

a = Analysis(
    ['../desktop/main.py'],
    pathex=['..'],
    binaries=[],
    datas=[],
    hiddenimports=['PySide6.QtWebSockets', 'backend.project_manager', 'backend.context_engine', 'backend.agents', 'backend.sandbox', 'backend.git_service'],
    hookspath=[],
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)
pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='AutoCoderProAI',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
)
coll = COLLECT(exe, a.binaries, a.zipfiles, a.datas, strip=False, upx=True, name='AutoCoderProAI')
