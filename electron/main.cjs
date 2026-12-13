const { app, BrowserWindow, Menu, ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

// Para las pruebas: usar otra carpeta de datos.
if (process.env.PORVENIR_DATOS) app.setPath("userData", process.env.PORVENIR_DATOS);

// Una sola caja abierta a la vez.
if (!app.requestSingleInstanceLock()) app.quit();

/** Archivos de datos en la carpeta del usuario; sobreviven a las actualizaciones. */
function dataFile(name) {
  if (!/^[a-z]+$/.test(name)) throw new Error("nombre no válido");
  return path.join(app.getPath("userData"), "datos", `${name}.json`);
}

ipcMain.on("disco:leer", (event, name) => {
  try {
    event.returnValue = fs.readFileSync(dataFile(name), "utf8");
  } catch {
    event.returnValue = null;
  }
});

// Se escribe en un archivo aparte y luego se renombra: un corte de luz no deja
// el archivo a medias.
ipcMain.on("disco:escribir", (event, name, text) => {
  try {
    const file = dataFile(name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const fd = fs.openSync(`${file}.tmp`, "w");
    fs.writeFileSync(fd, text);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fs.renameSync(`${file}.tmp`, file);
    event.returnValue = true;
  } catch (error) {
    console.error(error);
    event.returnValue = false;
  }
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: "#f7f1e8",
    icon: path.join(__dirname, "..", "dist", "icon.png"),
    webPreferences: { preload: path.join(__dirname, "preload.cjs") },
  });
  win.maximize();
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  // F11 pone o quita la pantalla completa.
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F11") {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });
  win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
});
app.on("second-instance", () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.on("window-all-closed", () => app.quit());
