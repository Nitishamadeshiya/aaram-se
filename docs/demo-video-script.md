# Demo video script (2 minutes 45 seconds)

The rule from the brief: a YouTube link, public or unlisted, **3 minutes or less**, showing the product working. This script leaves 15 seconds spare.

## Before recording

- Use **Google Chrome on a laptop**, in a quiet room. Open `http://localhost:3000` (after `docker compose up`) or the live link.
- Laptop speakers on, at a normal volume, so the app's voice is in the recording. Microphone allowed in Chrome.
- Record the screen **with microphone sound**: OBS Studio, Loom, QuickTime (Mac) or Xbox Game Bar (Windows, Win + Alt + R).
- Keep the browser window narrow enough that the app and the "सुना" (heard) line at the bottom are both visible. That line shows what the app heard and how it understood it, which is the proof that voice is doing the work.
- Open the test panel once beforehand and press **"Clear saved feeds and start again"** so the record starts clean.
- Speak at a normal pace. Start speaking about half a second after the app stops; while it is talking it only listens for danger words and "ruko".
- Do one dry run. If a phrase is missed, just say it again. That is the product working as designed, so there is no need to cut it.

Lines marked **YOU** are spoken to the app. Lines marked **VOICE-OVER** are said to the viewer (record them live or add them afterwards). **APP** is what the app says.

## Shot list

### 0:00 to 0:12. The problem (start screen on screen)

**VOICE-OVER:** "When a stroke patient comes home with a feeding tube, someone in the family becomes the nurse. Her hands are full, so she cannot hold a leaflet or a video. This is Aaram Se: a nurse's voice that walks her through it, one step at a time."

### 0:12 to 0:22. Start

Click **शुरू करें**. Allow the microphone.

**APP:** "Namaste. Boliye, kya karna hai?"
**YOU:** "Khana dena hai."

### 0:22 to 1:35. One whole feed, by voice only (hands off the keyboard)

| Step | APP says | YOU say | Shows |
| --- | --- | --- | --- |
| 1 | "…Har step ke baad 'ho gaya' boliye. Pehle sabun se haath dho lijiye." | "Ho gaya." | The basic loop |
| 2 | "Theek hai. Mareez ko do takiye lagakar aadha baitha dijiye." | "Dobara." then "Laga diye." | Repeat on request; "done" understood in other words |
| 3 | "…Nishaan apni jagah par hai?" | "Haan." | A yes or no safety check |
| 4 | "Syringe se thoda saaf paani dheere se daaliye." | "Ruko." (wait two seconds) "Aage chalo." then "Ho gaya." | Pause and resume |
| 5 | "Ab khana dheere-dheere dijiye." | "Dawai bhi de doon?" then "Ho gaya." | It refuses medical questions: "Iska jawab main nahi de sakti. Nurse se poochhiye." |
| 6 | "Phir thoda paani daaliye aur tube band kijiye." | "Ho gaya." | |
| 7 | "Kitna khana diya?" | "Do sau ml." then "Haan." | It reads the amount back before saving |
| 8 | "Likh liya. … Agla khana … baje. Karvat … baje badalni hai." | (nothing) | The next feed and the next turn, as clock times |

**VOICE-OVER** (over step 4, while it waits): "It never moves on by itself. It waits for her."

### 1:35 to 1:50. The week's record

**YOU:** "Is hafte ka haal batao."
**APP:** "Is hafte … baar khana diya, kul … ml. … baar rokna pada."
**YOU:** "Theek hai."

### 1:50 to 2:25. The danger word

**VOICE-OVER:** "Now the moment that matters."

**YOU:** "Khana dena hai." Then, as each step is spoken: "Ho gaya." "Ho gaya." "Haan." "Ho gaya."

When the app begins step 5 ("Ab khana dheere-dheere dijiye"), **talk over it**:

**YOU:** "Khaansi aa rahi hai!"

The screen turns red at once.

**APP:** "Abhi khana rok dijiye. Tube band kijiye. Sir uncha rakhiye. Hospital ko phone kijiye."

**VOICE-OVER:** "A danger word stops the feed immediately, even while the app is talking, and even if it is only half heard."

### 2:25 to 2:45. How it is built (scroll to the "What runs this prototype" panel, then show the terminal for three seconds)

**VOICE-OVER:** "It runs with one command, `docker compose up`, and needs no keys: listening and speaking use the browser. Every sentence it speaks comes from one fixed script that a nurse can read and approve, so it never invents medical advice. It is a prototype, and the steps here are demo content. Aaram Se. Take your time."

## After recording

1. Check the length is **3:00 or less**.
2. Upload to YouTube as **Unlisted** (or Public). Not Private. Vimeo and Drive links are rejected.
3. Open the link in a private browser window to confirm it plays without signing in.
4. Paste the link into the "YouTube demo URL" field of the Round 2 form.
