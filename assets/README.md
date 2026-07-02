# Assets Folder

This folder is for application icons and images.

## Required Files (Optional)

- **icon.png** - System tray icon (recommended: 256x256px PNG)
- **icon.ico** - Windows app icon (recommended: 256x256px ICO)

## Creating Icons

If you want custom icons:

1. Create a 256x256px image
2. Save as `icon.png` for tray icon
3. Convert to `.ico` format for Windows (use an online converter)
4. Save as `icon.ico`

Both files should be placed in this `assets/` folder.

## Default Behavior

If no icons are provided, Electron will use default icons. The app works perfectly without custom icons.

## Icon Design Tips

For best results:
- Use high contrast colors
- Keep design simple and recognizable
- Test at small sizes (16x16, 32x32)
- Ensure transparency works well on both dark and light backgrounds
