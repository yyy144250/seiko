// Local-only burned-in lyric extraction with macOS Vision.
// Usage: ocr-video input.mp4 output.json stepSeconds x y width height language
// ROI uses normalized bottom-left coordinates, like Vision.
import Foundation
import AVFoundation
import Vision

struct Hit: Codable { let text: String; let confidence: Float; let x: Double; let y: Double; let width: Double; let height: Double }
struct Frame: Codable { let timeUs: Int64; let hits: [Hit] }

guard CommandLine.arguments.count == 9 else {
    fputs("usage: ocr-video input output step x y width height language\n", stderr)
    exit(2)
}
let args = CommandLine.arguments
guard let step = Double(args[3]), step.isFinite, step > 0,
      let x = Double(args[4]), let y = Double(args[5]),
      let width = Double(args[6]), let height = Double(args[7]),
      [x, y, width, height].allSatisfy({ $0.isFinite }),
      x >= 0, y >= 0, width > 0, height > 0,
      x + width <= 1, y + height <= 1,
      !FileManager.default.fileExists(atPath: args[2]) else {
    fputs("Invalid step/ROI or output already exists\n", stderr)
    exit(2)
}
let asset = AVURLAsset(url: URL(fileURLWithPath: args[1]))
let generator = AVAssetImageGenerator(asset: asset)
generator.appliesPreferredTrackTransform = true
generator.requestedTimeToleranceBefore = .zero
generator.requestedTimeToleranceAfter = .zero
let roi = CGRect(x: x, y: y, width: width, height: height)
let duration = CMTimeGetSeconds(asset.duration)
guard duration.isFinite, duration > 0 else {
    fputs("Video duration is invalid\n", stderr)
    exit(2)
}
var frames: [Frame] = []
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = [args[8]]
request.usesLanguageCorrection = true
request.regionOfInterest = roi
request.minimumTextHeight = 0.008
for second in stride(from: 0.0, to: duration, by: step) {
    do {
        try autoreleasepool {
            var actual = CMTime.zero
            let image = try generator.copyCGImage(at: CMTime(seconds: second, preferredTimescale: 60000), actualTime: &actual)
            try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
            let hits = (request.results ?? []).compactMap { observation -> Hit? in
                guard let candidate = observation.topCandidates(1).first else { return nil }
                let b = observation.boundingBox
                return Hit(text: candidate.string, confidence: candidate.confidence, x: b.origin.x, y: b.origin.y, width: b.width, height: b.height)
            }
            frames.append(Frame(timeUs: Int64((CMTimeGetSeconds(actual)*1_000_000).rounded()), hits: hits))
        }
    } catch {
        fputs("OCR frame failed at \(second): \(error)\n", stderr)
        exit(1)
    }
    if frames.count % 20 == 0 { fputs("OCR \(Int(second))/\(Int(duration)) s\n", stderr) }
}
let encoder = JSONEncoder()
encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
try encoder.encode(frames).write(to: URL(fileURLWithPath: args[2]), options: .withoutOverwriting)
fputs("Saved \(frames.count) OCR frames\n", stderr)
