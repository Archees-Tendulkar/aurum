import cv2
import time
import random
import requests
from ultralytics import YOLO

# FastAPI backend endpoint
API_URL = "http://localhost:8000/evaluate_board"

# Configuration
CONFIDENCE_THRESHOLD = 0.60  # Only trigger sorting for confidence > 60%
DEBOUNCE_COOLDOWN = 3.0      # Seconds to wait before sending another scan for the same object
SCAN_DISPLAY_DURATION = 2.5  # Seconds to show the "ROUTED" banner on the frame

# YOLO classes we want to map specifically to e-waste
EWASTE_CLASSES = {"cell phone", "keyboard", "laptop", "tv", "remote", "mouse"}

def run_vision_loop():
    print("Loading YOLOv11 Model...")
    # Using the Nano model for fast CPU/Mac inference
    try:
        model = YOLO("yolov11n.pt")
    except Exception as e:
        print(f"Error loading YOLOv11 model. Attempting yolov8n.pt fallback... Details: {e}")
        model = YOLO("yolov8n.pt")
        
    print("Initializing Webcam (cv2.VideoCapture(0))...")
    cap = cv2.VideoCapture(0)
    
    if not cap.isOpened():
        print("\n[ERROR] Could not open webcam.")
        print("Please ensure your webcam is connected and that your terminal or terminal application has camera permissions on macOS.")
        print("Settings -> Privacy & Security -> Camera -> Allow your terminal (e.g., Terminal, VSCode, iTerm).")
        return

    # Track scan events to debounce/prevent spamming
    last_sent_timestamps = {}
    
    # Visual feedback overlay state
    feedback_text = ""
    feedback_color = (0, 255, 0)
    feedback_expiry = 0.0

    print("\n--------------------------------------------------------------")
    # ASCII Art banner
    print("   ___   _   _  ___   _   _  ___ ___ ")
    print("  / _ \\ | | | || _ \\ | | | ||   \\   \\")
    print(" | (_) || |_| ||   / | |_| || |) |) |")
    print("  \\___/  \\___/ |_|_\\  \\___/ |___/___/ ")
    print("--------------------------------------------------------------")
    print("Edge AI Sorting Loop is running!")
    print("Key Commands:")
    print("  - Press 'q' on the CV window to EXIT.")
    print("  - Press 's' on the CV window to FORCE SCAN/SEND current frame.")
    print("--------------------------------------------------------------\n")

    while True:
        ret, frame = cap.read()
        if not ret:
            print("Failed to grab webcam frame. Retrying...")
            time.sleep(0.1)
            continue
            
        current_time = time.time()
        
        # Run YOLO inference
        # stream=True handles frame pipelines efficiently
        results = model(frame, stream=True, verbose=False)
        
        best_detection = None
        best_conf = 0.0
        
        # Draw bounding boxes and collect candidates
        for r in results:
            boxes = r.boxes
            for box in boxes:
                cls_idx = int(box.cls[0])
                cls_name = model.names[cls_idx]
                conf = float(box.conf[0])
                
                # Draw boxes for all detected objects (helps user see what YOLO detects)
                x1, y1, x2, y2 = map(int, box.xyxy[0])
                cv2.rectangle(frame, (x1, y1), (x2, y2), (255, 165, 0), 2)
                cv2.putText(frame, f"{cls_name} {conf:.2f}", (x1, y1 - 10),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 165, 0), 2)
                
                # Filter for e-waste or target classes with high confidence
                if conf > CONFIDENCE_THRESHOLD:
                    if conf > best_conf:
                        best_conf = conf
                        best_detection = (cls_name, conf, (x1, y1, x2, y2))

        # Check if we should automatically scan and trigger the handshake
        if best_detection:
            detected_class, confidence, bbox = best_detection
            last_sent = last_sent_timestamps.get(detected_class, 0.0)
            
            # Auto-trigger if cooldown has expired
            if current_time - last_sent > DEBOUNCE_COOLDOWN:
                # Update cooldown timestamp first to prevent multiple threads/loops running
                last_sent_timestamps[detected_class] = current_time
                
                # Trigger handshake
                # Simulate weight: High yield is usually laptops (heavy) or phones (lighter)
                if detected_class == "laptop":
                    mock_weight = round(random.uniform(700.0, 1400.0), 2)
                elif detected_class == "cell phone":
                    mock_weight = round(random.uniform(130.0, 220.0), 2)
                else:
                    mock_weight = round(random.uniform(50.0, 600.0), 2)
                
                # Execute POST request to FastAPI Backend
                print(f"[EDGE-AI] Object '{detected_class}' detected ({confidence:.2f} conf). Simulating weight: {mock_weight}g...")
                try:
                    payload = {"object_class": detected_class, "weight": mock_weight}
                    res = requests.post(API_URL, json=payload, timeout=2.0)
                    
                    if res.status_code == 200:
                        data = res.json()
                        routing_bin = data.get("bin", "BIN_C")
                        process_name = data.get("process", "Shredding")
                        
                        # Set screen overlay feedback details
                        feedback_text = f"ROUTE: {detected_class.upper()} -> {routing_bin} ({process_name})"
                        feedback_expiry = current_time + SCAN_DISPLAY_DURATION
                        
                        # Color coding: A -> Green, B -> Yellow, C -> Blue
                        if routing_bin == "BIN_A":
                            feedback_color = (0, 255, 0) # Green (BGR)
                        elif routing_bin == "BIN_B":
                            feedback_color = (0, 165, 255) # Orange/Yellow
                        else:
                            feedback_color = (255, 0, 0) # Blue
                            
                        print(f"[BACKEND HANDSHAKE] Routed to {routing_bin} via {process_name}. Saved to SQLite.")
                    else:
                        print(f"[ERROR] Backend returned code {res.status_code}")
                except Exception as ex:
                    print(f"[ERROR] Could not connect to FastAPI Valuation Engine at {API_URL}. Details: {ex}")
                    feedback_text = "ERR: VALUATION ENGINE OFFLINE"
                    feedback_color = (0, 0, 255) # Red
                    feedback_expiry = current_time + SCAN_DISPLAY_DURATION

        # UI Overlays on cv2 Frame
        # 1. Title Banner
        cv2.rectangle(frame, (0, 0), (frame.shape[1], 40), (11, 15, 25), -1)
        cv2.putText(frame, "PROJECT AURUM - AI Edge Vision Active", (20, 25),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 165, 255), 2)
        
        # 2. Live routing feedback banner (draws if within expiry window)
        if current_time < feedback_expiry:
            # Draw banner behind text
            cv2.rectangle(frame, (0, frame.shape[0] - 80), (frame.shape[1], frame.shape[0] - 40), (17, 24, 39), -1)
            # Draw text
            cv2.putText(frame, feedback_text, (20, frame.shape[0] - 52),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.65, feedback_color, 2)
            
        # 3. Help Text (Bottom Right)
        cv2.putText(frame, "q: EXIT | s: FORCE SCAN", (frame.shape[1] - 220, frame.shape[0] - 15),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.45, (180, 180, 180), 1)

        # Show frame
        cv2.imshow("Project Aurum - E-Waste Sorting Camera", frame)
        
        # Handle keyboard input
        key = cv2.waitKey(1) & 0xFF
        if key == ord('q'):
            print("Exiting webcam vision loop...")
            break
        elif key == ord('s'):
            # Force scan: triggers a manual evaluation payload on whatever was detected,
            # or inputs a mock smartphone scan if nothing is in frame.
            print("[MANUAL SCAN TRIGGERED]")
            target_class = "cell phone"
            if best_detection:
                target_class = best_detection[0]
                
            mock_weight = round(random.uniform(150.0, 480.0), 2)
            print(f"[EDGE-AI] Manual scan injection: '{target_class}' @ {mock_weight}g")
            
            try:
                payload = {"object_class": target_class, "weight": mock_weight}
                res = requests.post(API_URL, json=payload, timeout=2.0)
                if res.status_code == 200:
                    data = res.json()
                    routing_bin = data.get("bin", "BIN_C")
                    process_name = data.get("process", "Shredding")
                    
                    feedback_text = f"MANUAL SCAN: {target_class.upper()} -> {routing_bin}"
                    feedback_expiry = current_time + SCAN_DISPLAY_DURATION
                    feedback_color = (255, 255, 255)
                    print(f"[BACKEND HANDSHAKE] Routed to {routing_bin}")
            except Exception as ex:
                print(f"[ERROR] Failed manual scan connection. Backend running? Details: {ex}")

    cap.release()
    cv2.destroyAllWindows()

if __name__ == "__main__":
    run_vision_loop()
