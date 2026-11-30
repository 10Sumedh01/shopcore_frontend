# Shopcore mobile app

Expo and React Native app for the existing Shopcore Django API. Keep the API URL in the app's local environment; no API secrets belong in `EXPO_PUBLIC_*` variables.

## Run locally

1. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_BASE_URL` to the Django API URL, including `/api/v1`.
2. Start the Django API, then run `npm install` and `npm start` from this directory.
3. Open the Expo project on a simulator/device, or use `npm run android` / `npm run ios`.

For Android emulators use `10.0.2.2` to reach the host computer. iOS simulators can use `localhost`. A physical phone needs the computer's LAN IP and both devices on the same network. Use HTTPS for deployed services.

The app uses Expo Router and the backend's existing product, branding, OTP, customer, wishlist, address, and order endpoints. It does not store customer session cookies or order confirmation tokens persistently. Native cookie handling and OTP delivery should be verified against the actual API on a device.

## Checks

```sh
npm run typecheck
npm run lint
```
