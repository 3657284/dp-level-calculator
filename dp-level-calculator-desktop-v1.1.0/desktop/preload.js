const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
    platform: process.platform,
    versions: {
        electron: process.versions.electron,
        node: process.versions.node,
    },
    exportHtmlReport: (html, defaultFileName) =>
        ipcRenderer.invoke('export-html-report', { html, defaultFileName }),
    exportPdfReport: (html, defaultFileName) =>
        ipcRenderer.invoke('export-pdf-report', { html, defaultFileName }),
});
