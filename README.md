# BIFROST QR FORGE (Stark // Asgardian QR Generator)

A zero-dependency, browser-based **QR Code Generator** styled with a Stark HUD / Asgardian thunderstorm aesthetic. Built entirely with vanilla **HTML**, **CSS**, and **JavaScript**, including a custom in-browser QR code matrix encoder and procedural canvas lightning effects.

## Features

- **Pure In-Browser QR Encoding (`QRForge`)**: Generates QR codes (Versions 1–10, up to 213 bytes, Byte mode with Reed-Solomon error correction) directly on an HTML5 `<canvas>` with zero external libraries or API calls.
- **URL Validation & Sanitization**: Automatically prepends `https://` when missing, validates `http:` / `https:` URLs and domain syntax, and blocks unsafe URI schemes (`javascript:`, `data:`, `vbscript:`).
- **Procedural Storm & Lightning Effects**: Fullscreen `<canvas>` lightning bolts, particle sparks, radial storm flash overlay, electrified input console, and screen-shake impact animation when forging a QR code.
- **Interactive 3D QR Pedestal**: CSS 3D perspective card with a flip-and-extrude reveal animation and real-time mouse-tilt tracking (`±18°`).
- **Live Color Customization**: Customize the **Arc Core (Foreground)** and **Shield Plate (Background)** colors and preview updates in real time.
- **High-Resolution PNG Export**: Download the generated QR code as a crisp `bifrost-qr-code.png` (rendered up to `1024px`).

## Project Structure

```text
avengers-qr-generator/
├── index.html   # Page markup, HUD console, color controls, and 3D QR pedestal
├── style.css    # Dark Stark/Asgardian styling, animations, and 3D card perspective
├── app.js       # Custom QR encoder (QRForge), URL validation, lightning canvas, and UI logic
└── README.md    # Project documentation
```

## How to Run

No installation, build step, or backend server is required.

### Option 1: Open Directly in a Browser
1. Navigate to the `avengers-qr-generator` folder.
2. Double-click `index.html` (or open it via **File → Open File** in any modern browser).

### Option 2: Run with a Local Static Server
From inside the `avengers-qr-generator` directory:

```bash
# Using Python
python -m http.server 5500
```

Or using VS Code **Live Server**, then visit:

```text
http://127.0.0.1:5500
```

## Usage

1. Enter a target URL (e.g., `https://avengers.initiative` or `example.com`) and press **Enter** or click **SUMMON**.
2. Optionally adjust the **ARC CORE (FG)** and **SHIELD PLATE (BG)** color pickers to customize the QR code colors.
3. Move your cursor over the 3D QR pedestal to tilt the card, or click **DOWNLOAD HIGH-RES PNG** to save `bifrost-qr-code.png`.
