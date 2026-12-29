# Memorial Agent

A voice companion app that helps you remember a loved one through conversation. I built it in memory of my father.

You add their stories, sayings and habits. The app uses them to shape an AI's replies, and can speak those replies in a cloned voice.

## Features

- Voice conversations in Tamil, with Hindi, Telugu, Malayalam, Kannada and English also selectable
- A memory bank for stories, traits, sayings, habits and values
- Voice cloning through ElevenLabs, with the phone's built-in voice as an alternative
- A choice of AI provider: Claude, OpenAI, Groq or Gemini
- Speech recognition through Whisper
- Daily reminders, plus backup and restore

## Built with

React Native (Expo SDK 54), TypeScript and AsyncStorage.

## Run it

```bash
npm install
npx expo start
```

Scan the QR code with Expo Go, then add your API key and your loved one's details in the Profile tab. Claude and Gemini also need a Groq key for speech recognition.

## Privacy

- Memories, settings and API keys are stored on your phone, and are not encrypted by the app.
- Messages, relevant memories and audio are sent to the AI and voice providers you choose.
- Backup files include your API keys. Don't share them.
- Only clone a voice if you have the right to use it.

No recordings or personal memories are included in this repository.

## Status

A personal project from April 2026. The source was restored from development logs in December 2026 and has not been retested since. App icons are not included.
