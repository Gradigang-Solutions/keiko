export const TEMPLATE_EXAMPLES = {
  condition: '{{#Extra}}<p>{{Extra}}</p>{{/Extra}}{{^Extra}}<p>none</p>{{/Extra}}',
  hint: '{{hint:Extra}}',
  drawing: '<svg viewBox="0 0 100 100"><path class="place" d="{{Path}}" fill="crimson"/></svg>',
} as const

export const TEMPLATE_REFERENCE = `Templates are HTML with Anki's syntax:
- {{Field}} shows a field. ${TEMPLATE_EXAMPLES.condition} shows a part only when it's filled, or empty. A front that shows no filled field makes no card.
- On the back, {{FrontSide}}<hr id=answer>{{Field}} repeats the front above the answer. ${TEMPLATE_EXAMPLES.hint} hides a field until it's tapped.
- A cloze note type has one template, whose sides show {{cloze:Text}}.
- Drawings are inline SVG, shapes and text only (no defs, use, image or gradients). A field can fill an attribute if its format is html: ${TEMPLATE_EXAMPLES.drawing}
- A file of the library shows with <img src="name">, never with url().
- Style with classes and css: ids are renamed, and <style> and scripts removed. Dark mode adds the class nightMode to .card itself: .card.nightMode { … }, .nightMode .place { … }. Most colours are fitted to it already (see colors).
- Cards are read on a phone, about 316 pixels wide: size drawings with viewBox, not width. In card_preview, @media and vw follow the browser's window instead.
Look at the result with card_preview when you have it.`
