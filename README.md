# Sushii

A portrait-only mobile management game. You watch over a little sushi shop from above and tell everyone what to do:

1. Tap a guest at the door and pick a seat.
2. Tap them again to take their order.
3. Tap the chef, choose the order and add the right ingredients.
4. When the dish is ready, tap the chef and serve it.
5. If the recipe is right the guest pays **100 coins** plus a speed tip. Wrong recipe: no coins.

Level up to unlock dishes (Maki, Nigiri, Dango, Ramen, Dumplings, Ebi Ramen), spend coins on upgrades and hire a second chef.

Built with three.js + Vite, wrapped for iOS with Capacitor. 3D models: `public/kit.glb` (sushi restaurant kit).

## Run in a browser

```bash
npm install
npm run dev
```

## Build the IPA

Pushing to `main` runs `.github/workflows/ios-ipa.yml` on a GitHub macOS runner and uploads an **unsigned** `Sushii.ipa` as a build artifact. Install it on an iPhone with a sideloading tool such as Sideloadly or AltStore, which signs it with your Apple ID.

To build a signed app yourself on a Mac:

```bash
npm install
npm run ios:sync
npx cap open ios
```

Then pick your team under Signing & Capabilities in Xcode and run on your phone.
