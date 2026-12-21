# Gallery

Turn a plain Markdown ` ```gallery ` block into an editorial horizontal photo strip—square-cropped, aligned with your note's left margin, bleeding cleanly to the right edge with smooth X-axis scrolling and a full-screen lightbox.

## Features

- **Effortless photo input**: Type `/gallery` to insert a dropzone, then click to multi-select photos or drag-and-drop images directly onto the gallery.
- **Editorial horizontal strip**: Square `1:1` cropped tiles that start flush with your text column and extend to the right edge of the canvas so the next photo peeks in.
- **Full-screen lightbox**: Click any photo to view it full-size with `←` / `→` keyboard navigation, swipe support, captions, and mobile swipe-back.
- **Plain Markdown underneath**: Stores standard `![caption](assets/...)` or `![caption](https://...)` lines inside the ` ```gallery ` fence so sync, backups, and exports stay portable.

## Example

````markdown
```gallery
![Snowy street](assets/photo1.jpg)
![Cherry blossoms](assets/photo2.jpg)
![Tokyo Skytree](assets/photo3.jpg)
```
````

## Changelog

### 1.1.3
- Removed scroll-snapping on the gallery strip for smooth, free horizontal scrolling.

### 1.1.2
- Removed overlay prev/next arrows and `×` close button from the lightbox for a completely clean view (click/tap or press `Esc` to close; swipe or use `←`/`→` to browse).

### 1.1.1
- Full-bleed horizontal scrolling: photo #1 starts aligned with the note's text column at rest, and photos now scroll smoothly all the way across to the left edge of the viewport instead of clipping at the text wrapper.

### 1.1.0
- Added a **Manage** button in the gallery header (same borderless style as Kanban) opening a thumbnail grid modal to drag-to-reorder, add more photos, or remove photos.
- Removed overlay remove buttons from the reading strip so photos stay completely clean.

### 1.0.0
- Initial release.
