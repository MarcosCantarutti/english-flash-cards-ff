export function speakWord(word: string, lang = 'en-US') {
  if (typeof window === 'undefined') return
  const synth = window.speechSynthesis
  if (!synth) return

  // Cancel anything currently speaking so the button feels responsive.
  synth.cancel()

  const utter = new SpeechSynthesisUtterance(word)
  utter.lang = lang
  utter.rate = 0.95
  utter.pitch = 1

  // Try to pick an English voice (if available) to increase chance of correct pronunciation.
  const voices = synth.getVoices?.() ?? []
  const english = voices.find((v) => v.lang?.toLowerCase().startsWith('en'))
  if (english) utter.voice = english

  synth.speak(utter)
}

