# Carga Preciosa for the App Store

An Xcode project with the whole game inside (`Web/`). It plays offline and collects nothing. It was written without a Mac: **it has never been compiled or run yet.** Do step 2 before uploading.

## Needed
- A Mac with a current Xcode, and the Apple ID signed in under Xcode > Settings > Accounts. The owner signs in; no password or code goes to an AI agent.
- A paid Apple Developer Program membership.
- `BUNDLE_ID`: [PLACEHOLDER], exactly as in the App Store Connect record. The project holds `com.example.cargapreciosa`, which Apple refuses.
- `TEAM_ID`: [PLACEHOLDER], ten characters, from developer.apple.com > Membership.

## Steps
1. From GitHub, not from the zip: `npm install && npm run ios` fills `ios/Web`. The zip already has it.
2. Open `CargaPreciosa.xcodeproj`. Target > Signing & Capabilities: choose the team, type the bundle ID. Run it on a real iPhone and try: a whole drive with sound, turning the phone, "Save picture" on a fall photo, closing and reopening (best score kept).
3. In Xcode: device "Any iOS Device", Product > Archive, Distribute App > App Store Connect > Upload.

The same from the terminal, in this folder:
```
xcodebuild -project CargaPreciosa.xcodeproj -scheme CargaPreciosa -destination "generic/platform=iOS" -archivePath build/CargaPreciosa.xcarchive -allowProvisioningUpdates DEVELOPMENT_TEAM=TEAM_ID PRODUCT_BUNDLE_IDENTIFIER=BUNDLE_ID archive
xcodebuild -exportArchive -archivePath build/CargaPreciosa.xcarchive -exportOptionsPlist ExportOptions.plist -exportPath build/export -allowProvisioningUpdates
```
That leaves `build/export/CargaPreciosa.ipa`: upload it with Apple's Transporter app.

## Good to know
- The version in App Store Connect must read the same as here (`MARKETING_VERSION`, now 1.6.0). Every further upload needs a higher `CURRENT_PROJECT_VERSION`.
- iPhone only, iOS 17 or newer, upright and sideways.
- App Store Connect also asks for screenshots, a description, an age rating, a support address and a privacy policy address.

## For an AI agent
Change only the bundle ID, the team and the build number. Leave `Web/` and the game alone. If something does not compile, stop and show the exact error. Do not press "Submit for Review": the owner does that.
