// Prepares an import folder for `python -m lecture_assistant.shared_notes` (ADR 0032).
// macOS only, no installation needed (PDFKit):
//   swift render_note.swift notes.pdf out-folder
// Writes out-folder/note.pdf and out-folder/pages/0001.png, ... Add note.json by hand.
import AppKit
import PDFKit

let arguments = CommandLine.arguments
guard arguments.count == 3, let document = PDFDocument(url: URL(fileURLWithPath: arguments[1]))
else {
    print("usage: swift render_note.swift notes.pdf out-folder")
    exit(2)
}
let folder = URL(fileURLWithPath: arguments[2])
let pages = folder.appendingPathComponent("pages")
try FileManager.default.createDirectory(at: pages, withIntermediateDirectories: true)
let copy = folder.appendingPathComponent("note.pdf")
try? FileManager.default.removeItem(at: copy)
try FileManager.default.copyItem(at: URL(fileURLWithPath: arguments[1]), to: copy)

let width = 1500  // sharp on high-density screens at the reader's width
for index in 0..<document.pageCount {
    guard let page = document.page(at: index) else { exit(1) }
    let box = page.bounds(for: .cropBox)
    let scale = CGFloat(width) / box.width
    let height = Int((box.height * scale).rounded())
    guard
        let bitmap = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: width, pixelsHigh: height, bitsPerSample: 8,
            samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
            bytesPerRow: 0, bitsPerPixel: 0),
        let context = NSGraphicsContext(bitmapImageRep: bitmap)
    else { exit(1) }
    let cg = context.cgContext
    cg.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
    cg.fill(CGRect(x: 0, y: 0, width: width, height: height))
    cg.scaleBy(x: scale, y: scale)
    page.draw(with: .cropBox, to: cg)
    guard let png = bitmap.representation(using: .png, properties: [:]) else { exit(1) }
    try png.write(to: pages.appendingPathComponent(String(format: "%04d.png", index + 1)))
}
print("\(document.pageCount) pages")
