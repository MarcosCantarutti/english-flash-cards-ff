# English Flashcards (Vite + React + TS)

Sistema de flashcards para aprendizado de inglês, rodando **100% local no navegador** (sem API paga e sem IA externa).

## Requisitos atendidos

- **Carregar palavras de JSON local**: `src/data/words.json`
- **Mostrar palavra primeiro** e revelar definição/exemplo com botão
- **Próxima palavra aleatória**, evitando repetição imediata
- **Botão de áudio (🔊)** com Web Speech API (`SpeechSynthesisUtterance`) em **en-US**
- **Interface simples, limpa, centralizada**
- Extras:
  - **Marcar como difícil** (persistido em `localStorage`)
  - **Progresso** (quantas palavras diferentes já foram vistas)
  - **Inverter card** (definição primeiro)

## Estrutura de arquivos (principal)

```
flash-cards-ff/
  src/
    data/
      words.json
    lib/
      random.ts
      speech.ts
      storage.ts
    App.tsx
    App.css
    index.css
    main.tsx
    types.ts
```

## Como rodar

```bash
npm install
npm run dev
```

## Como adicionar palavras

Edite `src/data/words.json` seguindo o formato:

```json
[
  {
    "word": "achieve",
    "definition": "to successfully reach a goal",
    "example": "She achieved her dreams."
  }
]
```

## Notas rápidas

- A pronúncia depende das vozes instaladas no sistema/navegador. O app força `utter.lang = "en-US"` e tenta escolher uma voz `en-*` quando disponível.
- Progresso e “difícil” ficam em `localStorage` com o prefixo `flashcards:`.
