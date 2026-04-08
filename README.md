# Build-a-River

An interactive 3D river formation simulator built with Three.js. Create, visualize, and explore how water shapes landscapes through erosion and deposition.

## Features

- 🌍 Interactive 3D terrain visualization using Three.js
- 💧 Real-time river flow simulation
- 🎮 Interactive controls for terrain manipulation
- 📊 Visual feedback on erosion and deposition
- 🎓 Educational tool for understanding fluvial geomorphology

## Getting Started

### Prerequisites

- A modern web browser (Chrome, Firefox, Safari, Edge)
- An OpenAI API key (for any AI features)

### Setup

1. Clone this repository
2. Copy `config.example.js` to `config.js`
3. Add your OpenAI API key to `config.js`:
   ```javascript
   window.OPENAI_API_KEY = 'your-api-key-here';
   ```
4. Open `index.html` in your browser

### Running with a Local Server

For best results, serve files through a local server:

```bash
# Python 3
python -m http.server 8000

# Or using Node.js (http-server)
npx http-server
```

Then visit `http://localhost:8000`

## Files

- `index.html` - Main application interface
- `game.js` - Core river simulation engine
- `display.html` - Display/visualization components
- `game-simple.js` - Simplified version for testing
- `style.css` - Application styles
- `config.example.js` - Configuration template (rename to config.js)
- `three.min.js` - Three.js library
- `design_doc.md` - Design documentation

## Usage

(Add usage instructions here based on your UI)

## License

(Add your chosen license here)

## Contributing

Contributions are welcome! Please feel free to submit issues or pull requests.
