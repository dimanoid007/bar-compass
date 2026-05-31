# Bar Compass

Mobile MVP for a compass that points to the nearest place where a user can drink alcohol.

## Run

```bash
npm install
npm run start
```

Open the project in Expo Go or a development build.

## Real place search

The app works without keys in demo mode. To use 2GIS Places API directly during local development, create `.env`:

```bash
EXPO_PUBLIC_2GIS_API_KEY=your_2gis_key
```

The client can also call your own backend proxy:

```bash
EXPO_PUBLIC_PLACES_PROXY_URL=https://your-api.example.com/places/nearby
```

Expected proxy response:

```json
{
  "places": [
    {
      "id": "bar-1",
      "name": "Pub Name",
      "address": "Street, 1",
      "latitude": 55.751244,
      "longitude": 37.618423,
      "isOpen": true,
      "rating": 4.7
    }
  ]
}
```

For production, prefer the proxy so mobile API keys are not shipped inside the app bundle.

