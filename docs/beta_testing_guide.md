# AdaptiFocus Beta Testing Guide

## For Batch Mates — How to Participate

### What is AdaptiFocus?
AdaptiFocus is a research project that helps you understand your study habits. It's a Chrome extension that uses domain lists and page-title keyword rules to tell the difference between study and distraction — for example, it can label an educational YouTube video as "study".

### Privacy & Data
- Nothing is sent until you sign in with Google and accept the **consent** screen
- Your data is **not anonymous**: it is linked to your Google account (name, email, account ID, profile picture URL)
- Page addresses are sent with URL parameters removed; page text is never collected (see "What We Track" below)
- Data is kept until you delete it — use **Delete my data** in the extension at any time
- Data is not sold or used for advertising. Full details: [privacy policy](../extension/privacy_policy.html)

---

## Setup Instructions (2 minutes)

### Step 1: Install Extension
For the beta, install from the GitHub release zip using "Load unpacked". (An unlisted Chrome Web Store listing is coming later.)

1. Download `extension.zip` from the [latest release](https://github.com/PrageethBanuka/adaptifocus/releases/latest)
2. Unzip it to a folder on your computer
3. Open Chrome → `chrome://extensions`
4. Turn on **Developer Mode** (top-right toggle)
5. Click **Load unpacked** → Select the unzipped folder
6. You should see 🎯 AdaptiFocus in your toolbar

### Step 2: Sign In
Click the 🎯 AdaptiFocus icon in your toolbar → Click **"Sign in with Google"** → Choose your Google account.

### Step 3: Give Consent
A consent screen will appear. Read it and accept. Data collection starts only after you accept.

### Step 4: Start Studying!
- Click **Start Session** when you begin studying
- Enter your study topic (e.g., "Data Structures")
- Browse normally — the extension works in the background
- You'll see real-time classification of each site (Study/Distraction/Neutral)
- You'll receive gentle nudges if you drift to distraction sites

---

## What the Extension Does

### Smart Classification
AdaptiFocus doesn't just block domains — it understands **what you're actually doing**:

| You're Browsing | Classification |
|---|---|
| YouTube → MIT Algorithm Lecture | ✅ **Study** |
| YouTube → Cat Videos | ❌ **Distraction** |
| Reddit → Python Programming | ✅ **Study** |
| Reddit → Memes | ❌ **Distraction** |
| Google Scholar | ✅ **Study** |
| Instagram | ❌ **Distraction** |

### Duration
**2 weeks** of normal browsing with the extension active.

### What We Track
- Website domain, and the page address with URL parameters removed (e.g. `https://www.youtube.com/watch`)
- Page title
- When each visit started and how long it lasted
- Study session start/end times and the topic you type
- The study/distraction/neutral label assigned to each page
- Interventions shown (and their level) and your response (complied, dismissed, overrode)
- Corrections you submit ("not a distraction")
- Your Google account name, email, account ID and profile picture URL

### What We DON'T Track
- Page text or content
- Form inputs or passwords
- Keystrokes
- Screenshots
- Google search queries
- URL parameters

### Experiment Groups
You'll be randomly assigned to one of three groups:
1. **Adaptive**: Full AdaptiFocus with graduated interventions
2. **Static Block**: Simple blocking of known distraction sites
3. **Control**: Extension tracks only, no interventions

You won't know which group you're in until the study ends.

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Extension not loading | Check `chrome://extensions` → make sure it's enabled |
| "Cannot connect to server" | Server may be down — try again in a few minutes |
| Sign in not working | Make sure you allow third-party cookies for the popup |
| No nudges appearing | You might be in the control group |
| Want to delete data | Click the extension → "Delete my data" |

---

## After the Study
We'll share aggregate findings with all participants. Your data is kept until you delete it — use "Delete my data" in the extension when you no longer want it stored.

**Questions?** Contact: [CONTACT EMAIL — set before release]
