const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("garmentCAD", {
  saveText: (payload) => ipcRenderer.invoke("file:save", payload),
  openText: (filters) => ipcRenderer.invoke("file:open", filters)
});
