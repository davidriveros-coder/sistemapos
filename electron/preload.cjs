const { contextBridge, ipcRenderer } = require("electron");

// Guardado en disco para las ventas pendientes y la copia de productos.
contextBridge.exposeInMainWorld("disco", {
  leer: (name) => ipcRenderer.sendSync("disco:leer", name),
  escribir: (name, text) => ipcRenderer.sendSync("disco:escribir", name, text),
});
