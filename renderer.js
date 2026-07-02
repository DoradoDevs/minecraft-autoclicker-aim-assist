const { ipcRenderer } = require('electron');

// DOM Elements
const cpsSlider = document.getElementById('cpsSlider');
const cpsValue = document.getElementById('cpsValue');
const statusBadge = document.getElementById('statusBadge');
const toggleKeybind = document.getElementById('toggleKeybind');
const humanizationToggle = document.getElementById('humanizationToggle');
const aimAssistToggle = document.getElementById('aimAssistToggle');
const aimSettings = document.getElementById('aimSettings');
const aimStrengthSlider = document.getElementById('aimStrengthSlider');
const aimStrengthValue = document.getElementById('aimStrengthValue');
const aimRangeSlider = document.getElementById('aimRangeSlider');
const aimRangeValue = document.getElementById('aimRangeValue');
const panicQuitBtn = document.getElementById('panicQuitBtn');
const clickCount = document.getElementById('clickCount');
const currentMode = document.getElementById('currentMode');

// State
let isEnabled = false;
let isClicking = false;
let activeKeybindInput = null;
let currentConfig = {
  clicksPerSecond: 10,
  clickType: 'left',
  toggleHotkey: 'F6',
  humanization: true,
  aimAssist: false,
  aimStrength: 50,
  aimRange: 150
};

// Initialize
ipcRenderer.send('get-config');

// CPS Slider
cpsSlider.addEventListener('input', (e) => {
  const value = e.target.value;
  cpsValue.textContent = value;
  currentConfig.clicksPerSecond = parseInt(value);
  updateConfig();
});

// Click Type Toggle Buttons
document.querySelectorAll('.toggle-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentConfig.clickType = btn.dataset.type;
    updateConfig();
  });
});

// Humanization Toggle
humanizationToggle.addEventListener('change', (e) => {
  currentConfig.humanization = e.target.checked;
  updateConfig();
});

// Aim Assist Toggle
aimAssistToggle.addEventListener('change', (e) => {
  currentConfig.aimAssist = e.target.checked;
  aimSettings.style.display = e.target.checked ? 'block' : 'none';
  updateConfig();
});

// Aim Strength Slider
aimStrengthSlider.addEventListener('input', (e) => {
  const value = e.target.value;
  aimStrengthValue.textContent = `${value}%`;
  currentConfig.aimStrength = parseInt(value);
  updateConfig();
});

// Aim Range Slider
aimRangeSlider.addEventListener('input', (e) => {
  const value = e.target.value;
  aimRangeValue.textContent = `${value}px`;
  currentConfig.aimRange = parseInt(value);
  updateConfig();
});

// Keybind Input Handling
toggleKeybind.addEventListener('click', () => {
  if (activeKeybindInput) {
    activeKeybindInput.classList.remove('listening');
  }

  activeKeybindInput = toggleKeybind;
  toggleKeybind.classList.add('listening');
  toggleKeybind.value = 'Press a key...';
});

toggleKeybind.addEventListener('blur', () => {
  if (toggleKeybind.classList.contains('listening')) {
    toggleKeybind.classList.remove('listening');
    toggleKeybind.value = currentConfig.toggleHotkey;
    activeKeybindInput = null;
  }
});

toggleKeybind.addEventListener('keydown', (e) => {
  e.preventDefault();

  if (!toggleKeybind.classList.contains('listening')) return;

  let key = e.key;

  // Convert key to proper format
  if (key.startsWith('F') && key.length <= 3 && !isNaN(key.substring(1))) {
    // F1-F12 keys
    key = key.toUpperCase();
  } else if (key.length === 1) {
    // Single character keys
    key = key.toUpperCase();
  } else if (key === ' ') {
    key = 'Space';
  } else if (key === 'Escape') {
    key = 'Esc';
  } else {
    // Capitalize first letter for other keys
    key = key.charAt(0).toUpperCase() + key.slice(1);
  }

  // Don't allow Tab or Enter
  if (key === 'Tab' || key === 'Enter') {
    toggleKeybind.blur();
    return;
  }

  toggleKeybind.value = key;
  toggleKeybind.classList.remove('listening');
  currentConfig.toggleHotkey = key;
  updateConfig();
  activeKeybindInput = null;

  // Blur after a short delay
  setTimeout(() => toggleKeybind.blur(), 100);
});

// Panic quit
panicQuitBtn.addEventListener('click', () => {
  ipcRenderer.send('panic-quit');
});

// Update Config
function updateConfig() {
  ipcRenderer.send('update-config', currentConfig);
}

// Listen for status updates
ipcRenderer.on('status-update', (event, status) => {
  isEnabled = status.enabled;
  isClicking = status.clicking;
  updateUI(status);
});

// Listen for config updates
ipcRenderer.on('config-updated', (event, config) => {
  currentConfig = config;

  // Update UI to match config
  cpsSlider.value = config.clicksPerSecond;
  cpsValue.textContent = config.clicksPerSecond;
  toggleKeybind.value = config.toggleHotkey;
  humanizationToggle.checked = config.humanization;

  // Update active buttons
  document.querySelectorAll('.toggle-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.type === config.clickType);
  });
});

// Update UI based on status
function updateUI(status) {
  const { enabled, clicking, count } = status;

  if (enabled) {
    statusBadge.classList.add('active');

    if (clicking) {
      statusBadge.textContent = 'Active';
      currentMode.textContent = 'Clicking';
    } else {
      statusBadge.textContent = 'Enabled';
      currentMode.textContent = 'Hold to Click';
    }
  } else {
    statusBadge.classList.remove('active');
    statusBadge.textContent = 'Disabled';
    currentMode.textContent = 'Disabled';
  }

  clickCount.textContent = `${count || 0} clicks`;
}

// Prevent accidental keybind triggers while typing
document.addEventListener('keydown', (e) => {
  if (activeKeybindInput && activeKeybindInput.classList.contains('listening')) {
    e.preventDefault();
  }
});

// ==================== TAB SWITCHING ====================
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const tabName = btn.dataset.tab;

    // Switch tab buttons
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    // Switch tab content
    document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
    document.getElementById(tabName + 'Tab').classList.add('active');

    // Load armor swap state when switching to armor tab
    if (tabName === 'armor') {
      ipcRenderer.send('get-armor-config');
    }
  });
});

// ==================== ARMOR SWAP ====================
let isCalibrating = false;
let calibrationStep = 0;

const armorWelcome = document.getElementById('armorWelcome');
const armorCalibrationInProgress = document.getElementById('armorCalibrationInProgress');
const armorConfigured = document.getElementById('armorConfigured');
const startCalibrationBtn = document.getElementById('startCalibrationBtn');
const cancelCalibrationBtn = document.getElementById('cancelCalibrationBtn');
const recalibrateBtn = document.getElementById('recalibrateBtn');
const testArmorSwapBtn = document.getElementById('testArmorSwapBtn');
const armorSwapKeybind = document.getElementById('armorSwapKeybind');
const armorDelaySlider = document.getElementById('armorDelaySlider');
const armorDelayValue = document.getElementById('armorDelayValue');

// Start calibration
startCalibrationBtn.addEventListener('click', () => {
  ipcRenderer.send('start-armor-calibration');
});

// Cancel calibration
cancelCalibrationBtn.addEventListener('click', () => {
  ipcRenderer.send('cancel-armor-calibration');
});

// Recalibrate
recalibrateBtn.addEventListener('click', () => {
  ipcRenderer.send('start-armor-calibration');
});

// Test armor swap
testArmorSwapBtn.addEventListener('click', () => {
  ipcRenderer.send('test-armor-swap');
});

// Armor delay slider
armorDelaySlider.addEventListener('input', (e) => {
  const value = e.target.value;
  armorDelayValue.textContent = `${value}ms`;
  ipcRenderer.send('update-armor-config', { delay: parseInt(value) });
});

// Armor swap keybind
armorSwapKeybind.addEventListener('click', () => {
  if (activeKeybindInput) {
    activeKeybindInput.classList.remove('listening');
  }

  activeKeybindInput = armorSwapKeybind;
  armorSwapKeybind.classList.add('listening');
  armorSwapKeybind.value = 'Press a key...';
});

armorSwapKeybind.addEventListener('blur', () => {
  if (armorSwapKeybind.classList.contains('listening')) {
    armorSwapKeybind.classList.remove('listening');
    ipcRenderer.send('get-armor-config');
    activeKeybindInput = null;
  }
});

armorSwapKeybind.addEventListener('keydown', (e) => {
  e.preventDefault();

  if (!armorSwapKeybind.classList.contains('listening')) return;

  let key = e.key;

  // Convert key to proper format (same logic as toggle keybind)
  if (key.startsWith('F') && key.length <= 3 && !isNaN(key.substring(1))) {
    key = key.toUpperCase();
  } else if (key.length === 1) {
    key = key.toUpperCase();
  } else if (key === ' ') {
    key = 'Space';
  } else if (key === 'Escape') {
    key = 'Esc';
  } else {
    key = key.charAt(0).toUpperCase() + key.slice(1);
  }

  if (key === 'Tab' || key === 'Enter') {
    armorSwapKeybind.blur();
    return;
  }

  armorSwapKeybind.value = key;
  armorSwapKeybind.classList.remove('listening');
  ipcRenderer.send('update-armor-config', { hotkey: key });
  activeKeybindInput = null;

  setTimeout(() => armorSwapKeybind.blur(), 100);
});

// Listen for armor config updates
ipcRenderer.on('armor-config-updated', (event, armorConfig) => {
  if (armorConfig.calibrated) {
    armorWelcome.style.display = 'none';
    armorCalibrationInProgress.style.display = 'none';
    armorConfigured.style.display = 'block';

    armorSwapKeybind.value = armorConfig.hotkey;
    armorDelaySlider.value = armorConfig.delay;
    armorDelayValue.textContent = `${armorConfig.delay}ms`;
  } else {
    armorWelcome.style.display = 'block';
    armorCalibrationInProgress.style.display = 'none';
    armorConfigured.style.display = 'none';
  }
});

// Listen for calibration updates
ipcRenderer.on('armor-calibration-update', (event, data) => {
  armorWelcome.style.display = 'none';
  armorCalibrationInProgress.style.display = 'block';
  armorConfigured.style.display = 'none';

  const { step, total, instruction, title } = data;

  document.getElementById('calibrationStepNum').textContent = step;
  document.getElementById('calibrationInstruction').textContent = instruction;
  document.getElementById('calibrationStepTitle').textContent = title;

  const progress = (step / total) * 100;
  document.getElementById('calibrationProgress').style.width = `${progress}%`;
});

// Initialize armor config on load
ipcRenderer.send('get-armor-config');
