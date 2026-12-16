# Kawaii

A portrait-only mobile platformer. A little orange cat gallops through pastel levels seen from the side: it looks 2D, but everything is 3D.

- **Tap** to jump. Hold for a higher jump, or tap quickly for a short hop.
- **Tap again in the air** to do a flip, which is a second jump.
- Jump over crates, hurdles, gaps, spikes, rolling balls and floating blocks. Run *under* the bees.
- Grab square coins. You earn 1–3 stars per level, depending on how many coins you grab.
- Spend coins in the shop on bubble shields, a coin magnet and lucky paws.

Built with three.js and Vite, and wrapped for iOS with Capacitor 8.7.1. The cat is one static mesh. The game builds a quadruped skeleton for it at load time, paints the skin weights, and animates it procedurally: gallop, jump, flip, land, idle, happy and hurt.

## Run locally

```bash
npm install
npm run dev
```

## IPA

`codemagic.yaml` (workflow `ios-unsigned-ipa`) and `.github/workflows/ios-ipa.yml` both build an **unsigned** `Kawaii.ipa` from `main`. You can sideload it with Sideloadly or AltStore, which sign it with your Apple ID.

## Credits

- Cat model: "Cute Cartoon Cat Low Poly Game Ready" by [3Dima](https://sketchfab.com/Hdjusj), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It was rigged and animated in code for this game.
- Fonts: Bungee and Outfit (SIL Open Font License).
