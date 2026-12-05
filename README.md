# FileCanvas

A Windows-first local canvas for collecting related files, previewing supported formats, and connecting files with notes and arrows.

## Run locally

Requires Node.js 22.12+ and npm.

```powershell
npm install
npm run dev
```

The first launch needs the Electron Windows runtime. If the default GitHub download is unavailable in your network, set `ELECTRON_MIRROR` to an accessible Electron mirror before running `npm run dev`.

## Current MVP

- Drag files from Windows Explorer or use **添加文件**. Files are copied into the app's local data folder; the source file is not moved or modified.
- Arrange file cards and editable note nodes on an infinite canvas, then connect them by dragging from a node handle.
- The board and imported file copies are saved locally. Cloud sync is not enabled.
- Inline preview is available for common images, PDF (automatically fits the preview width), Markdown, Mermaid (`.mmd` / `.mermaid`), text/code files, and `.docx`.
- Other file formats can still be imported as attachments and opened with a system app. Text previews are limited to 2 MB; DOCX previews are limited to 20 MB; imports are limited to 50 MB per file.
- The preview panel reports whether the original file changed or is no longer available. The imported copy remains the board's snapshot.

The MVP does not yet render draw.io or PlantUML files as diagrams, generate code graphs, preview legacy `.doc` or Excel/PowerPoint documents, import folders recursively, or synchronize across devices.

In development, app data is stored in `.filecanvas-data` inside this project folder to keep it on the project drive. Imported files are not uploaded to a service.

## Windows installer

The Windows x64 installer is built with:

```powershell
npm run dist:win
```

The setup executable is written to `release\FileCanvas-Setup-<version>-x64.exe`. The build script keeps npm, Electron, electron-builder, and temporary build files under `.cache` in the project folder. If GitHub downloads are unavailable on your network, set accessible mirrors before building:

```powershell
$env:ELECTRON_MIRROR = "https://mirrors.huaweicloud.com/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder-binaries"
npm run dist:win
```

The guided per-user installer lets you choose the application install directory and creates Desktop and Start Menu shortcuts. FileCanvas requires Windows 10 or later. On first launch, choose a dedicated data folder on a local drive other than C:. The app stores this choice for the current Windows user and starts with a blank board. If the selected folder already contains a FileCanvas board, the app asks before reusing it; unrecognized non-empty folders are left untouched.

Uninstalling removes the application but keeps the selected board-data folder so it can be reused after reinstalling. The installer is unsigned and Windows may show a SmartScreen or unknown-publisher warning. Automatic updates and hosted downloads are not configured.

## Checks

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```
