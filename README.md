# Headway London

> [!WARNING]
> This project is deprecated. https://headway-wheat.vercel.app no longer works. However, this repo will still remain public for local use and production. Please note production use should not be used for financial gain.

A real-time London bus tracking application that visualizes bus routes, headways, and live vehicle positions using data from [Transport for London (TfL)](https://api.tfl.gov.uk/) and [bustimes.org](https://bustimes.org/).

## Features

- **Live Bus Tracking**: View real-time positions of buses on your selected routes
- **Headway Visualization**: See the spacing between buses on a route to identify bunching or gaps
- **Arrival Predictions**: Get live arrival predictions for all stops on a route
- **Multi-Route Support**: Track multiple bus routes simultaneously
- **Auto-Refresh**: Automatically update bus positions at configurable intervals
- **Supplementary Data**: Enhanced vehicle tracking via bustimes.org integration
- **Persistent Settings**: Your routes and preferences are automatically saved and restored on page reload
- **Theme Selection**: Choose between light, dark, or system-default color themes

## Tech Stack

### Frontend
- **React 19** with React Compiler
- **Vite** for fast development and building
- **ESLint** for code quality

### Backend
- **Express.js 5** for the API server
- **Node.js** runtime

### APIs
- **TfL Unified API** - Primary source for route data, stop sequences, and arrival predictions
- **bustimes.org** - Supplementary source for real-time vehicle GPS positions

## Getting Started

### Environment Variables
Some need to be set in your .env:
```env
TFL_APP_ID=
TFL_APP_Key=
```

### Prerequisites

- Node.js 18+ recommended
- npm or yarn

### Installation

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd headwaylondon
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Create a `.env` file in the root directory (optional):
   ```env
   PORT=3001
   ```

### Development

Start both the frontend dev server and backend API server:

```bash
npm run dev
```

I do not recommend running it as a one-liner, I use concurrently to do this. 
Instead, I recommend using two different terminals for the frontend and backend.

This runs:
- Vite dev server (frontend) on `http://localhost:5173`
- Express server (backend API) on `http://localhost:3001`

You can also run them separately:

```bash
# Frontend only
npm run dev:web

# Backend only
npm run dev:server
```

### Build for Production

```bash
npm run build
```

### Preview Production Build

```bash
npm run preview
```

### Linting

```bash
npm run lint
```

## Project Structure

```
headwaylondon/
├── src/                    # Frontend React source
│   ├── components/         # React components
│   │   ├── Header.jsx
│   │   ├── RouteControls.jsx
│   │   ├── RoutesInputPanel.jsx
│   │   ├── OptionsPanel.jsx
│   │   ├── HelpPanel.jsx
│   │   └── RouteDiagram.jsx
│   ├── utils/              # Utility functions
│   ├── api.js              # API client functions
│   ├── App.jsx             # Main application component
│   ├── App.css             # Application styles
│   ├── index.css           # Global styles
│   └── main.jsx            # Entry point
├── server/                 # Backend Express server
│   ├── index.js            # Main server file with API routes
│   ├── tflClient.js        # TfL API client with caching
│   └── bustimesClient.js   # bustimes.org API client
├── public/                 # Static assets
├── package.json            # Project dependencies and scripts
├── vite.config.js          # Vite configuration
└── eslint.config.js        # ESLint configuration
```

## API Endpoints

The backend server proxies requests to external APIs:

### TfL Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /api/line/:lineId/info` | Route metadata (origin/destination, stops, disruptions) |
| `GET /api/line/:lineId/sequence` | Ordered stop sequence and route geometry |
| `GET /api/line/:lineId/arrivals` | Live vehicle predictions |
| `GET /api/stop/:stopId/arrivals` | Arrivals for a specific stop |

### bustimes.org Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /api/bustimes/services?search=` | Search for bus service by route number |
| `GET /api/bustimes/vehicles?service=` | Live GPS positions for a service |

### Health Check

| Endpoint | Description |
|----------|-------------|
| `GET /api/health` | Server health check |

## Configuration

### Options Panel

The application includes an options panel where you can configure:

- **Target Headway (minutes)**: Desired spacing between buses
- **Average Stop Time (seconds)**: Time spent at each stop for calculations
- **Auto-Refresh**: Enable/disable automatic updates
- **Refresh Interval (seconds)**: How often to poll for updates
- **Theme**: Choose between light, dark, or system-default color themes

### Persistent Settings

Your tracked routes and all option settings are automatically saved to your browser's local storage. When you return to the application, your previous session will be restored automatically. To clear saved routes, use the "Clear All" button in the Routes panel.

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3001` | Port for the Express backend server |

## License

This project is provided as-is for educational and informational purposes.

## Acknowledgments

- [Transport for London](https://tfl.gov.uk/) for providing open bus data
- [bustimes.org](https://bustimes.org/) for supplementary vehicle tracking data
- [Vite](https://vitejs.dev/) for the excellent build tooling
- [React](https://react.dev/) for the UI library

## Contributing

Contributions are welcome! Please feel free to submit issues and pull requests.
