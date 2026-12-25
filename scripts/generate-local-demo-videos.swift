import Foundation
import AppKit
import AVFoundation
import CoreVideo

struct DemoSpec {
    let mp4Name: String
    let posterName: String
    let sourceImage: String
    let badge: String
    let title: String
}

let cwd = FileManager.default.currentDirectoryPath
let outDir = "\(cwd)/public/demo-videos"
try? FileManager.default.createDirectory(atPath: outDir, withIntermediateDirectories: true)

let specs: [DemoSpec] = [
    DemoSpec(mp4Name: "demo-1-shampoo.mp4", posterName: "demo-1-shampoo-poster.jpg", sourceImage: "\(cwd)/public/products/shampoo.jpg", badge: "SAMPLE • STEP 1", title: "Anti-Hair Fall Cleanse"),
    DemoSpec(mp4Name: "demo-2-mask.mp4", posterName: "demo-2-mask-poster.jpg", sourceImage: "\(cwd)/public/products/mask.jpg", badge: "SAMPLE • STEP 2", title: "Shining Silk Mask"),
    DemoSpec(mp4Name: "demo-3-serum.mp4", posterName: "demo-3-serum-poster.jpg", sourceImage: "\(cwd)/public/products/serum.jpg", badge: "SAMPLE • STEP 3", title: "Soft & Silky Serum"),
    DemoSpec(mp4Name: "demo-4-combo.mp4", posterName: "demo-4-combo-poster.jpg", sourceImage: "\(cwd)/public/products/combo.png", badge: "SAMPLE • ROUTINE", title: "4-in-1 Complete Set"),
    DemoSpec(mp4Name: "demo-5-results.mp4", posterName: "demo-5-results-poster.jpg", sourceImage: "\(cwd)/public/products/shampoo2.jpg", badge: "SAMPLE • RESULTS", title: "Salon Glass-Hair Shine"),
]

let width = 720
let height = 1280
let fps: Int32 = 30
let totalFrames = 108 // 3.6 seconds crisp loop

func drawFrame(image: NSImage, spec: DemoSpec, progress: CGFloat) -> CGImage? {
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(
        data: nil,
        width: width,
        height: height,
        bitsPerComponent: 8,
        bytesPerRow: width * 4,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    ) else { return nil }

    let nsCtx = NSGraphicsContext(cgContext: ctx, flipped: false)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = nsCtx

    // Crisp warm Luxe Moon cream matte stage matching Luxe Moon packshots (no dark washes)
    NSColor(calibratedRed: 0.985, green: 0.968, blue: 0.945, alpha: 1.0).setFill()
    NSRect(x: 0, y: 0, width: width, height: height).fill()

    // Fit full packshot cleanly without horizontal text clipping + gentle 1.0 -> 1.04 Ken Burns motion
    let imgSize = image.size
    if imgSize.width > 0 && imgSize.height > 0 {
        let baseScale = min(CGFloat(width) * 0.96 / imgSize.width, CGFloat(height) * 0.86 / imgSize.height)
        let zoom = 1.0 + 0.04 * sin(progress * .pi)
        let drawW = imgSize.width * baseScale * zoom
        let drawH = imgSize.height * baseScale * zoom
        let offsetX = (CGFloat(width) - drawW) / 2.0 + (progress - 0.5) * 8.0
        let offsetY = (CGFloat(height) - drawH) / 2.0
        image.draw(in: NSRect(x: offsetX, y: offsetY, width: drawW, height: drawH), from: .zero, operation: .sourceOver, fraction: 1.0)
    }

    // Minimal clean Sample Tag Pill at top-left (zero gradients or colliding footer text)
    let pillRect = NSRect(x: 30, y: CGFloat(height) - 78, width: 214, height: 34)
    NSColor(calibratedRed: 0.18, green: 0.12, blue: 0.08, alpha: 0.86).setFill()
    NSBezierPath(roundedRect: pillRect, xRadius: 17, yRadius: 17).fill()

    let pillAttr: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: 14, weight: .bold),
        .foregroundColor: NSColor(calibratedRed: 0.94, green: 0.74, blue: 0.48, alpha: 1.0),
    ]
    spec.badge.draw(in: NSRect(x: 46, y: CGFloat(height) - 71, width: 190, height: 22), withAttributes: pillAttr)

    NSGraphicsContext.restoreGraphicsState()
    return ctx.makeImage()
}

func savePoster(cgImage: CGImage, path: String) {
    let rep = NSBitmapImageRep(cgImage: cgImage)
    if let data = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.92]) {
        try? data.write(to: URL(fileURLWithPath: path))
    }
}

func createPixelBuffer(from cgImage: CGImage, pool: CVPixelBufferPool?) -> CVPixelBuffer? {
    var pixelBufferOut: CVPixelBuffer?
    let status: CVReturn
    if let pool = pool {
        status = CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pixelBufferOut)
    } else {
        let attrs: [CFString: Any] = [
            kCVPixelBufferCGImageCompatibilityKey: true,
            kCVPixelBufferCGBitmapContextCompatibilityKey: true,
        ]
        status = CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_32BGRA, attrs as CFDictionary, &pixelBufferOut)
    }
    guard status == kCVReturnSuccess, let pb = pixelBufferOut else { return nil }
    CVPixelBufferLockBaseAddress(pb, [])
    defer { CVPixelBufferUnlockBaseAddress(pb, []) }
    guard let data = CVPixelBufferGetBaseAddress(pb) else { return nil }
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    if let ctx = CGContext(
        data: data,
        width: width,
        height: height,
        bitsPerComponent: 8,
        bytesPerRow: CVPixelBufferGetBytesPerRow(pb),
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    ) {
        ctx.draw(cgImage, in: CGRect(x: 0, y: 0, width: width, height: height))
    }
    return pb
}

for spec in specs {
    guard let img = NSImage(contentsOfFile: spec.sourceImage) else {
        fputs("Skipping missing image: \(spec.sourceImage)\n", stderr)
        continue
    }
    let mp4Path = "\(outDir)/\(spec.mp4Name)"
    let posterPath = "\(outDir)/\(spec.posterName)"
    try? FileManager.default.removeItem(atPath: mp4Path)

    let outputURL = URL(fileURLWithPath: mp4Path)
    let writer = try AVAssetWriter(outputURL: outputURL, fileType: .mp4)
    let videoSettings: [String: Any] = [
        AVVideoCodecKey: AVVideoCodecType.h264,
        AVVideoWidthKey: width,
        AVVideoHeightKey: height,
        AVVideoCompressionPropertiesKey: [
            AVVideoAverageBitRateKey: 1_400_000,
            AVVideoProfileLevelKey: AVVideoProfileLevelH264MainAutoLevel,
        ],
    ]
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: videoSettings)
    input.expectsMediaDataInRealTime = false
    let pbAttrs: [String: Any] = [
        kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32BGRA),
        kCVPixelBufferWidthKey as String: width,
        kCVPixelBufferHeightKey as String: height,
    ]
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: pbAttrs)
    writer.add(input)
    writer.startWriting()
    writer.startSession(atSourceTime: .zero)

    for frameIdx in 0..<totalFrames {
        while !input.isReadyForMoreMediaData {
            Thread.sleep(forTimeInterval: 0.005)
        }
        let progress = CGFloat(frameIdx) / CGFloat(max(1, totalFrames - 1))
        if let cgImg = drawFrame(image: img, spec: spec, progress: progress) {
            if frameIdx == 15 {
                savePoster(cgImage: cgImg, path: posterPath)
            }
            if let pb = createPixelBuffer(from: cgImg, pool: adaptor.pixelBufferPool) {
                let pts = CMTime(value: CMTimeValue(frameIdx), timescale: fps)
                adaptor.append(pb, withPresentationTime: pts)
            }
        }
    }

    input.markAsFinished()
    let sem = DispatchSemaphore(value: 0)
    writer.finishWriting { sem.signal() }
    sem.wait()
    print("Generated \(spec.mp4Name) + \(spec.posterName)")
}
