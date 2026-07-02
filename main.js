const { app, BrowserWindow, ipcMain, globalShortcut, Tray, Menu, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const mouseController = require('./mouse-controller');
const ClickHumanizer = require('./humanizer');

// Try to load aim assist, but don't crash if it fails
let aimAssist;
try {
  aimAssist = require('./aim-assist');
} catch (error) {
  console.error('Aim assist disabled:', error.message);
  // Create a dummy aim assist object
  aimAssist = {
    assist: () => null
  };
}

let mainWindow;
let tray = null;
let clickInterval = null;
let aimAssistInterval = null;
let isEnabled = false; // Master on/off toggle
let isClicking = false; // Currently clicking (when mouse held)
let clickCount = 0;
let isMouseDown = false; // Track if left mouse is being held

// Humanization system
const humanizer = new ClickHumanizer();

// Clicking configuration
let config = {
  clicksPerSecond: 10,
  clickType: 'left', // 'left' or 'right'
  toggleHotkey: 'F6',
  humanization: true,
  aimAssist: false,
  aimStrength: 50,
  aimRange: 150
};

// Armor swap configuration
let armorConfig = {
  calibrated: false,
  hotkey: 'F7',
  delay: 35,
  equipHelmet: [0, 0],
  equipChest: [0, 0],
  equipLegs: [0, 0],
  equipBoots: [0, 0],
  invHelmet: [0, 0],
  invChest: [0, 0],
  invLegs: [0, 0],
  invBoots: [0, 0]
};

let isArmorCalibrating = false;
let armorCalibrationStep = 0;

// Define these once at module level to avoid duplication
let koffi, user32, GetAsyncKeyState, GetCursorPos, POINT_STRUCT;

function initializeClickCapture() {
  if (!koffi) {
    koffi = require('koffi');
    user32 = koffi.load('user32.dll');
    GetAsyncKeyState = user32.func('short GetAsyncKeyState(int vKey)');

    POINT_STRUCT = koffi.struct('POINT_ARMOR', {
      x: 'long',
      y: 'long'
    });

    GetCursorPos = user32.func('bool GetCursorPos(POINT_ARMOR *lpPoint)');
  }
}

function getArmorSettingsFile() {
  return path.join(app.getPath('userData'), 'armor-settings.json');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 480,
    height: 650,
    resizable: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    },
    frame: true,
    autoHideMenuBar: true,
    skipTaskbar: false,
    show: true
  });

  mainWindow.loadFile('index.html');

  // Handle window close - minimize to tray instead
  mainWindow.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      mainWindow.hide();

      // Show notification first time
      if (tray && !tray.notificationShown) {
        tray.displayBalloon({
          title: 'Autoclicker',
          content: 'App minimized to system tray. Right-click tray icon to quit.',
          icon: path.join(__dirname, 'assets', 'icon.png')
        });
        tray.notificationShown = true;
      }
    }
  });

  // Uncomment for debugging
  // mainWindow.webContents.openDevTools();
}

function createTray() {
  // Create tray icon (will use default if custom icon not available)
  const iconPath = path.join(__dirname, 'assets', 'icon.png');

  // Use default icon if custom icon doesn't exist
  try {
    if (require('fs').existsSync(iconPath)) {
      tray = new Tray(iconPath);
    } else {
      // Use a default system icon
      tray = new Tray(require('electron').nativeImage.createEmpty());
    }
  } catch (err) {
    tray = new Tray(require('electron').nativeImage.createEmpty());
  }
  tray.notificationShown = false;

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show Autoclicker',
      click: () => {
        mainWindow.show();
      }
    },
    {
      label: 'Toggle On/Off',
      click: () => {
        toggleEnabled();
      }
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.isQuitting = true;
        stopClicking();
        app.quit();
      }
    }
  ]);

  tray.setToolTip('Autoclicker - Disabled');
  tray.setContextMenu(contextMenu);

  // Double click tray to show window
  tray.on('double-click', () => {
    mainWindow.show();
  });
}

function performHumanizedClick() {
  try {
    // Don't move mouse - just click at current position
    const clickDuration = config.humanization ? humanizer.getClickDuration() : 100;

    // Perform click with variable duration
    const success = mouseController.click(config.clickType, clickDuration);

    if (success) {
      clickCount++;
      console.log(`Click ${clickCount} sent (${config.clickType}, ${clickDuration}ms)`);
    } else {
      console.error('Click failed');
    }

  } catch (error) {
    console.error('Click error:', error);
    stopClicking();
  }
}

function startClicking() {
  if (isClicking || !isEnabled) return;

  isClicking = true;
  clickCount = 0;
  humanizer.reset();

  console.log(`Starting autoclicker at ${config.clicksPerSecond} CPS`);

  const baseInterval = 1000 / config.clicksPerSecond;

  function scheduleClick() {
    if (!isClicking || !isMouseDown) {
      stopClicking();
      return;
    }

    performHumanizedClick();

    // Calculate next interval
    let nextInterval = baseInterval;
    if (config.humanization) {
      nextInterval = humanizer.getClickInterval(baseInterval);
      const pause = humanizer.getOccasionalPause();
      nextInterval += pause;
    }

    // Schedule next click
    clickInterval = setTimeout(scheduleClick, nextInterval);
  }

  // Start immediately
  scheduleClick();
  updateStatus();
}

function stopClicking() {
  if (!isClicking) return;

  isClicking = false;

  if (clickInterval) {
    clearTimeout(clickInterval);
    clickInterval = null;
  }

  updateStatus();
}

function startAimAssist() {
  if (aimAssistInterval || !config.aimAssist) return;

  console.log(`✓ Aim assist started (strength: ${config.aimStrength}%, range: ${config.aimRange}px)`);

  // Run aim assist at 60 FPS for smooth movement
  aimAssistInterval = setInterval(() => {
    if (!config.aimAssist) {
      stopAimAssist();
      return;
    }

    try {
      const newPos = aimAssist.assist(config.aimStrength, config.aimRange);

      if (newPos) {
        // Move mouse smoothly towards target
        mouseController.moveMouse(newPos.x, newPos.y);
      }
    } catch (error) {
      console.error('Aim assist loop error:', error);
    }
  }, 16); // ~60 FPS
}

function stopAimAssist() {
  if (!aimAssistInterval) return;

  clearInterval(aimAssistInterval);
  aimAssistInterval = null;
  console.log('✓ Aim assist stopped');
}

function toggleEnabled() {
  isEnabled = !isEnabled;

  if (!isEnabled) {
    stopClicking();
    stopAimAssist();
  } else if (config.aimAssist) {
    startAimAssist();
  }

  updateStatus();
}

function updateStatus() {
  const status = isEnabled ? (isClicking ? 'Active (Clicking)' : 'Enabled (Hold to Click)') : 'Disabled';

  if (tray) {
    tray.setToolTip(`Autoclicker - ${status}`);
  }

  if (mainWindow) {
    mainWindow.webContents.send('status-update', {
      enabled: isEnabled,
      clicking: isClicking,
      count: clickCount
    });
  }
}

app.whenReady().then(() => {
  createWindow();
  createTray();

  // Load armor settings
  loadArmorSettings();

  // Register toggle hotkey
  try {
    globalShortcut.register(config.toggleHotkey, () => {
      toggleEnabled();
    });
  } catch (err) {
    console.error('Failed to register toggle hotkey:', err);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });

  // Global mouse event monitoring
  startMouseMonitoring();
});

function startMouseMonitoring() {
  // Initialize Windows API function once
  let GetAsyncKeyState;
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    GetAsyncKeyState = user32.func('short GetAsyncKeyState(int vKey)');
    console.log('✓ Mouse monitoring initialized');
  } catch (error) {
    console.error('Failed to initialize mouse monitoring:', error);
    return;
  }

  const VK_LBUTTON = 0x01; // Left mouse button

  // Poll mouse button state at high frequency
  setInterval(() => {
    if (!isEnabled) {
      if (isMouseDown) {
        isMouseDown = false;
        stopClicking();
      }
      return;
    }

    try {
      // Check if the PHYSICAL button is being held (bit 0x8000)
      // Also check bit 0x0001 to see if button was pressed since last check
      const state = GetAsyncKeyState(VK_LBUTTON);
      const isPhysicallyPressed = (state & 0x8000) !== 0;

      if (isPhysicallyPressed && !isMouseDown) {
        // Physical mouse button just pressed
        isMouseDown = true;
        console.log('Mouse button pressed - starting autoclicker');
        startClicking();
      } else if (!isPhysicallyPressed && isMouseDown) {
        // Physical mouse button released
        isMouseDown = false;
        console.log('Mouse button released - stopping autoclicker');
        stopClicking();
      }
    } catch (error) {
      console.error('Mouse detection error:', error);
    }
  }, 8); // Check every 8ms for more responsive detection
}

app.on('window-all-closed', (e) => {
  e.preventDefault();
  // Don't quit on window close - keep running in tray
});

app.on('will-quit', () => {
  stopClicking();
  globalShortcut.unregisterAll();
  mouseController.cleanup();
});

// ==================== ARMOR SWAP FUNCTIONS ====================
function loadArmorSettings() {
  try {
    const settingsFile = getArmorSettingsFile();
    if (fs.existsSync(settingsFile)) {
      const data = fs.readFileSync(settingsFile, 'utf8');
      const saved = JSON.parse(data);
      Object.assign(armorConfig, saved);

      if (armorConfig.calibrated) {
        registerArmorHotkey();
      }
      console.log('✓ Armor swap settings loaded');
    }
  } catch (error) {
    console.error('Failed to load armor settings:', error);
  }
}

function saveArmorSettings() {
  try {
    const settingsFile = getArmorSettingsFile();
    fs.writeFileSync(settingsFile, JSON.stringify(armorConfig, null, 2));
    console.log('✓ Armor swap settings saved');
  } catch (error) {
    console.error('Failed to save armor settings:', error);
  }
}

function registerArmorHotkey() {
  try {
    globalShortcut.unregister(armorConfig.hotkey);
    globalShortcut.register(armorConfig.hotkey, () => {
      if (!isArmorCalibrating) {
        performArmorSwap();
      }
    });
    console.log(`✓ Armor swap hotkey registered: ${armorConfig.hotkey}`);
  } catch (err) {
    console.error('Failed to register armor swap hotkey:', err);
  }
}

function performArmorSwap() {
  console.log('Performing armor swap...');
  console.log('Armor config:', JSON.stringify(armorConfig, null, 2));

  try {
    const delay = armorConfig.delay;

    // Press E to open inventory
    console.log('Opening inventory (E key)...');
    const ePressed = mouseController.pressKey('e');
    console.log('E key pressed:', ePressed);
    mouseController.sleep(100);

    // Swap each armor piece sequentially
    console.log('Swapping helmet...');
    swapArmorPiece(armorConfig.invHelmet, armorConfig.equipHelmet, delay);
    console.log('Swapping chest...');
    swapArmorPiece(armorConfig.invChest, armorConfig.equipChest, delay);
    console.log('Swapping legs...');
    swapArmorPiece(armorConfig.invLegs, armorConfig.equipLegs, delay);
    console.log('Swapping boots...');
    swapArmorPiece(armorConfig.invBoots, armorConfig.equipBoots, delay);

    // Close inventory
    console.log('Closing inventory (E key)...');
    mouseController.pressKey('e');

    console.log('✓ Armor swap complete');
  } catch (error) {
    console.error('Armor swap error:', error);
  }
}

function swapArmorPiece(invPos, equipPos, delay) {
  // This executes synchronously with blocking sleep
  mouseController.moveMouse(invPos[0], invPos[1]);
  mouseController.sleep(delay);
  mouseController.click('left', 10);

  mouseController.sleep(delay);
  mouseController.moveMouse(equipPos[0], equipPos[1]);
  mouseController.sleep(delay);
  mouseController.click('left', 10);

  mouseController.sleep(delay);
  mouseController.moveMouse(invPos[0], invPos[1]);
  mouseController.sleep(delay);
  mouseController.click('left', 10);
  mouseController.sleep(delay);
}

function startArmorCalibration() {
  isArmorCalibrating = true;
  armorCalibrationStep = 0;

  const steps = [
    { name: 'equipHelmet', label: 'EQUIPPED HELMET', desc: 'Click on your EQUIPPED helmet slot (on your character)' },
    { name: 'equipChest', label: 'EQUIPPED CHESTPLATE', desc: 'Click on your EQUIPPED chestplate slot' },
    { name: 'equipLegs', label: 'EQUIPPED LEGGINGS', desc: 'Click on your EQUIPPED leggings slot' },
    { name: 'equipBoots', label: 'EQUIPPED BOOTS', desc: 'Click on your EQUIPPED boots slot' },
    { name: 'invHelmet', label: 'INVENTORY HELMET', desc: 'Click the INVENTORY slot where you\'ll store the spare helmet' },
    { name: 'invChest', label: 'INVENTORY CHESTPLATE', desc: 'Click the INVENTORY slot for spare chestplate' },
    { name: 'invLegs', label: 'INVENTORY LEGGINGS', desc: 'Click the INVENTORY slot for spare leggings' },
    { name: 'invBoots', label: 'INVENTORY BOOTS', desc: 'Click the INVENTORY slot for spare boots' }
  ];

  setTimeout(() => {
    captureNextArmorClick(steps);
  }, 3000);

  mainWindow.webContents.send('armor-calibration-update', {
    step: 0,
    total: steps.length,
    title: 'CALIBRATION STARTING',
    instruction: 'Open your Minecraft inventory (fullscreen). Calibration starts in 3 seconds...'
  });
}

function captureNextArmorClick(steps) {
  if (armorCalibrationStep >= steps.length) {
    finishArmorCalibration();
    return;
  }

  const step = steps[armorCalibrationStep];

  mainWindow.webContents.send('armor-calibration-update', {
    step: armorCalibrationStep + 1,
    total: steps.length,
    title: step.label,
    instruction: step.desc
  });

  // Initialize click capture system
  initializeClickCapture();

  const VK_LBUTTON = 0x01;
  let wasPressed = false;
  let clickDetected = false;

  const checkInterval = setInterval(() => {
    // Check if calibration was cancelled
    if (!isArmorCalibrating) {
      clearInterval(checkInterval);
      if (global.armorCalibrationInterval) {
        clearInterval(global.armorCalibrationInterval);
        global.armorCalibrationInterval = null;
      }
      return;
    }

    if (clickDetected) return;

    try {
      const state = GetAsyncKeyState(VK_LBUTTON);
      const isPressed = (state & 0x8000) !== 0;

      // Detect on press (not release)
      if (isPressed && !wasPressed) {
        wasPressed = true;
        clickDetected = true;

        const point = {};
        GetCursorPos(point);

        armorConfig[step.name] = [point.x, point.y];
        console.log(`✓ Captured ${step.name}: ${point.x}, ${point.y}`);

        clearInterval(checkInterval);
        armorCalibrationStep++;

        setTimeout(() => {
          if (isArmorCalibrating) {
            captureNextArmorClick(steps);
          }
        }, 800);
      } else if (!isPressed && wasPressed) {
        wasPressed = false;
      }
    } catch (error) {
      console.error('Click capture error:', error);
      clearInterval(checkInterval);
      cancelArmorCalibration();
    }
  }, 5);

  // Store the interval globally so we can cancel it
  global.armorCalibrationInterval = checkInterval;
}

function finishArmorCalibration() {
  isArmorCalibrating = false;
  armorConfig.calibrated = true;
  saveArmorSettings();
  registerArmorHotkey();

  mainWindow.webContents.send('armor-config-updated', armorConfig);
  console.log('✓ Armor calibration complete');
}

function cancelArmorCalibration() {
  isArmorCalibrating = false;
  armorCalibrationStep = 0;

  // Clear any running intervals
  if (global.armorCalibrationInterval) {
    clearInterval(global.armorCalibrationInterval);
    global.armorCalibrationInterval = null;
  }

  mainWindow.webContents.send('armor-config-updated', armorConfig);
}

// IPC Handlers
ipcMain.on('toggle-enabled', () => {
  toggleEnabled();
});

ipcMain.on('update-config', (event, newConfig) => {
  const wasClicking = isClicking;

  if (wasClicking) {
    stopClicking();
  }

  // Update toggle hotkey if changed
  if (newConfig.toggleHotkey && newConfig.toggleHotkey !== config.toggleHotkey) {
    globalShortcut.unregister(config.toggleHotkey);
    config.toggleHotkey = newConfig.toggleHotkey;
    try {
      globalShortcut.register(config.toggleHotkey, () => {
        toggleEnabled();
      });
    } catch (err) {
      console.error('Failed to register new toggle hotkey:', err);
    }
  }

  // Update other config
  if (newConfig.clicksPerSecond !== undefined) config.clicksPerSecond = newConfig.clicksPerSecond;
  if (newConfig.clickType !== undefined) config.clickType = newConfig.clickType;
  if (newConfig.humanization !== undefined) config.humanization = newConfig.humanization;
  if (newConfig.aimAssist !== undefined) {
    const wasAimAssistEnabled = config.aimAssist;
    config.aimAssist = newConfig.aimAssist;

    // Start or stop aim assist based on state
    if (config.aimAssist && isEnabled && !wasAimAssistEnabled) {
      startAimAssist();
    } else if (!config.aimAssist && wasAimAssistEnabled) {
      stopAimAssist();
    }
  }
  if (newConfig.aimStrength !== undefined) config.aimStrength = newConfig.aimStrength;
  if (newConfig.aimRange !== undefined) config.aimRange = newConfig.aimRange;

  if (wasClicking && isEnabled && isMouseDown) {
    startClicking();
  }

  event.reply('config-updated', config);
});

ipcMain.on('get-config', (event) => {
  event.reply('config-updated', config);
});

// Panic quit: immediately stop all automation and exit the app.
ipcMain.on('panic-quit', async () => {
  const result = await dialog.showMessageBox(mainWindow, {
    type: 'warning',
    buttons: ['Cancel', 'Quit Now'],
    defaultId: 0,
    title: 'Panic Quit',
    message: 'Stop everything and quit?',
    detail: 'This immediately stops clicking/aim-assist and closes the app.'
  });

  if (result.response === 1) {
    stopClicking();
    stopAimAssist();
    globalShortcut.unregisterAll();

    app.isQuitting = true;
    app.quit();
  }
});

// Armor swap IPC handlers
ipcMain.on('get-armor-config', (event) => {
  event.reply('armor-config-updated', armorConfig);
});

ipcMain.on('update-armor-config', (event, updates) => {
  if (updates.hotkey && updates.hotkey !== armorConfig.hotkey) {
    globalShortcut.unregister(armorConfig.hotkey);
    armorConfig.hotkey = updates.hotkey;
    if (armorConfig.calibrated) {
      registerArmorHotkey();
    }
  }

  if (updates.delay !== undefined) {
    armorConfig.delay = updates.delay;
  }

  saveArmorSettings();
  event.reply('armor-config-updated', armorConfig);
});

ipcMain.on('start-armor-calibration', () => {
  startArmorCalibration();
});

ipcMain.on('cancel-armor-calibration', () => {
  cancelArmorCalibration();
});

ipcMain.on('test-armor-swap', () => {
  setTimeout(() => {
    performArmorSwap();
  }, 3000);
});
