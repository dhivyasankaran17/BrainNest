// In-app dictation. Audio is transcribed ON THE PHONE only
// (requiresOnDeviceRecognition). If on-device recognition is not available
// for the language, we say so and the keyboard's own mic is the fallback;
// audio is never sent to a speech server by this app.
//
// The native module is not part of Expo Go, so it is loaded only when the
// app is a development build that includes it.
import { requireOptionalNativeModule } from 'expo';
import { useCallback, useEffect, useRef, useState } from 'react';

type SpeechModule = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;

/** True in a development or store build; false in Expo Go. */
export const speechAvailable = requireOptionalNativeModule('ExpoSpeechRecognition') != null;

function speech(): SpeechModule | null {
  if (!speechAvailable) return null;
  // Loaded lazily so Expo Go never touches the missing native module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('expo-speech-recognition') as typeof import('expo-speech-recognition')).ExpoSpeechRecognitionModule;
}

function locale(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en-US';
  } catch {
    return 'en-US';
  }
}

/**
 * Live dictation into a text value. `start(base)` begins listening and calls
 * onText(base + what you said so far) as you speak.
 */
export function useDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const base = useRef('');
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  useEffect(() => {
    const mod = speech();
    if (!mod) return;
    const subs = [
      mod.addListener('result', (e) => {
        const said = e.results[0]?.transcript ?? '';
        const sep = base.current && !/\s$/.test(base.current) ? ' ' : '';
        onTextRef.current(`${base.current}${sep}${said}`);
      }),
      mod.addListener('end', () => setListening(false)),
      mod.addListener('error', (e) => {
        setListening(false);
        if (e.error === 'aborted') return;
        if (e.error === 'no-speech' || e.error === 'speech-timeout') setMessage('I didn’t hear anything. Tap the mic and try again.');
        else if (e.error === 'not-allowed' || e.error === 'language-not-supported' || e.error === 'service-not-allowed') {
          setMessage(
            'On-device speech recognition isn’t available for your language on this iPhone, and BrainNest won’t send your voice to a server. Use the microphone on your keyboard instead.',
          );
        } else setMessage(`Dictation stopped (${e.message || e.error}). You can type, or use the keyboard’s mic.`);
      }),
    ];
    return () => {
      subs.forEach((s) => s.remove());
      try {
        mod.abort();
      } catch {
        // nothing to stop
      }
    };
  }, []);

  const start = useCallback(async (current: string) => {
    const mod = speech();
    setMessage(null);
    if (!mod) {
      setMessage('The in-app mic needs the BrainNest development build. In Expo Go, use the mic on your keyboard.');
      return;
    }
    const perm = await mod.requestPermissionsAsync();
    if (!perm.granted) {
      setMessage('Microphone or speech permission is off. You can turn it on in iPhone Settings → BrainNest, or keep using the keyboard’s mic.');
      return;
    }
    if (!mod.supportsOnDeviceRecognition()) {
      setMessage(
        'This iPhone can’t transcribe speech on the device for your language, and BrainNest won’t send your voice to a server. Use the microphone on your keyboard instead.',
      );
      return;
    }
    base.current = current;
    mod.start({
      lang: locale(),
      interimResults: true,
      continuous: true,
      requiresOnDeviceRecognition: true,
      addsPunctuation: true,
    });
    setListening(true);
  }, []);

  const stop = useCallback(() => {
    speech()?.stop();
    setListening(false);
  }, []);

  return { available: speechAvailable, listening, message, start, stop, clearMessage: () => setMessage(null) };
}
