// Processo principal do Electron: abre o jogo em uma janela própria no Windows.
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

function criarJanela() {
  const janela = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 960,
    minHeight: 600,
    useContentSize: true,
    backgroundColor: '#05030f',
    title: 'SLZ Underground',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: true,
    },
  });

  // F11 alterna a tela cheia da própria janela
  janela.webContents.on('before-input-event', (evento, tecla) => {
    if (tecla.type === 'keyDown' && tecla.key === 'F11') {
      evento.preventDefault();
      if (!tecla.isAutoRepeat) janela.setFullScreen(!janela.isFullScreen());
    }
  });

  // O jogo é offline: não navega nem abre outras janelas
  janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  janela.webContents.on('will-navigate', (evento) => evento.preventDefault());

  janela.once('ready-to-show', () => janela.show());
  janela.loadFile(path.join(__dirname, 'index.html'));
  // "Sair do jogo" chama window.close(), que aqui fecha a janela de verdade
}

// Usa a placa de vídeo dedicada em notebooks com duas GPUs
app.commandLine.appendSwitch('force_high_performance_gpu');
// A rádio pode começar a tocar sem exigir um clique extra
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('allow-file-access-from-files'); // modelos .glb lidos de assets/models

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  criarJanela();
});

app.on('window-all-closed', () => app.quit());
