const { app, BrowserWindow, shell, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

function createWindow() {
    const win = new BrowserWindow({
        width: 1240,
        height: 840,
        minWidth: 960,
        minHeight: 680,
        title: '差压液位计算 v1.1.0',
        autoHideMenuBar: true,
        backgroundColor: '#f1f5f9',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });

    win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

    // 外部链接用系统浏览器打开
    win.webContents.setWindowOpenHandler(({ url }) => {
        shell.openExternal(url);
        return { action: 'deny' };
    });
}

ipcMain.handle('export-html-report', async (event, payload) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const { filePath, canceled } = await dialog.showSaveDialog(win, {
        title: '导出工程计算书 (HTML)',
        defaultPath: (payload && payload.defaultFileName) || '差压液位计算书.html',
        filters: [{ name: 'HTML 计算书', extensions: ['html'] }],
    });
    if (canceled || !filePath) {
        return { canceled: true };
    }
    await fs.promises.writeFile(filePath, payload.html, 'utf8');
    return { canceled: false, filePath };
});

ipcMain.handle('export-pdf-report', async (event, payload) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const { filePath, canceled } = await dialog.showSaveDialog(win, {
        title: '导出工程计算书 (PDF)',
        defaultPath: (payload && payload.defaultFileName) || '差压液位计算书.pdf',
        filters: [{ name: 'PDF 计算书', extensions: ['pdf'] }],
    });
    if (canceled || !filePath) {
        return { canceled: true };
    }

    const printWin = new BrowserWindow({
        show: false,
        width: 900,
        height: 1200,
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
        },
    });

    try {
        const dataUrl = 'data:text/html;charset=utf-8,' + encodeURIComponent(payload.html);
        await printWin.loadURL(dataUrl);
        const pdfBuffer = await printWin.webContents.printToPDF({
            pageSize: 'A4',
            printBackground: true,
            preferCSSPageSize: true,
        });
        await fs.promises.writeFile(filePath, pdfBuffer);
        return { canceled: false, filePath };
    } finally {
        if (!printWin.isDestroyed()) {
            printWin.close();
        }
    }
});

app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});
