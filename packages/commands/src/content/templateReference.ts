export const TEMPLATE_EXAMPLES = {
  condition: '{{#Extra}}<p>{{Extra}}</p>{{/Extra}}{{^Extra}}<p>none</p>{{/Extra}}',
  hint: '{{hint:Extra}}',
  drawing: '<svg viewBox="0 0 100 100"><path class="place" d="{{Path}}" fill="crimson"/></svg>',
  largeImage: '.card img { display: block; width: 100%; height: auto }',
} as const

export const TEMPLATE_REFERENCE = `Templates are HTML with Anki's syntax:
- {{Field}} shows a field. ${TEMPLATE_EXAMPLES.condition} shows a part only when it's filled, or empty. A front that shows no filled field makes no card.
- On the back, {{FrontSide}}<hr id=answer>{{Field}} keeps the front exactly as it was, whatever you wrap it in, and draws what follows the line below it, in a .card of its own. For another look on the back (a smaller image), leave that line out and write the fields themselves. ${TEMPLATE_EXAMPLES.hint} hides a field until it's tapped.
- A cloze note type has one template, whose sides show {{cloze:Text}}.
- Drawings are inline SVG, shapes and text only (no defs, use, image or gradients). A field can fill an attribute if its format is html: ${TEMPLATE_EXAMPLES.drawing}
- A file of the library shows with <img src="name">, never with url().
- Style with classes and css: ids are renamed, and <style> and scripts removed. Dark mode adds the class nightMode to .card itself: .card.nightMode { … }, .nightMode .place { … }. Most colours are fitted to it already (see colors).
- Cards are read on a phone, about 316 pixels wide, and what goes past the sides is cut off (no negative margins): size drawings with viewBox, not width. ${TEMPLATE_EXAMPLES.largeImage} shows images as large as a card allows. In card_preview, @media, vw and vh follow the browser's window instead.
Look at the result with card_preview when you have it.`
