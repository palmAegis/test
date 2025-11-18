// Roboflow API Configuration
const ROBOFLOW_API_KEY = 'KOIYcp3E5rAFhgSploex';
const ROBOFLOW_API_URL = 'https://serverless.roboflow.com';
const ROBOFLOW_MODEL_ID = 'ganoderma-1/4';

let selectedFile = null;
let previewImage = null;
let stream = null;
let videoElement = null;

// Helper: convert File to Base64 string
function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const result = reader.result;
            const base64 = typeof result === 'string' ? result.split(',')[1] : '';
            resolve(base64);
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

// DOM Elements
const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const apiKeyInput = document.getElementById('apiKey');
const detectBtn = document.getElementById('detectBtn');
const cameraBtn = document.getElementById('cameraBtn');
const captureBtn = document.getElementById('captureBtn');
const stopCameraBtn = document.getElementById('stopCameraBtn');
const previewSection = document.getElementById('previewSection');
const previewImageEl = document.getElementById('previewImage');
const cameraSection = document.getElementById('cameraSection');
const cameraVideo = document.getElementById('cameraVideo');
const resultsSection = document.getElementById('resultsSection');
const resultCanvas = document.getElementById('resultCanvas');
const loading = document.getElementById('loading');
const error = document.getElementById('error');
const detectionCount = document.getElementById('detectionCount');
const detectionsList = document.getElementById('detectionsList');

// Set API key (pre-filled)
apiKeyInput.value = ROBOFLOW_API_KEY;

// Upload area click handler
uploadArea.addEventListener('click', () => {
    fileInput.click();
});

// Drag and drop handlers
uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('dragover');
});

uploadArea.addEventListener('dragleave', () => {
    uploadArea.classList.remove('dragover');
});

uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
    const files = e.dataTransfer.files;
    if (files.length > 0) {
        handleFileSelect(files[0]);
    }
});

// File input change handler
fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        handleFileSelect(e.target.files[0]);
    }
});

// Handle file selection
function handleFileSelect(file) {
    if (!file.type.startsWith('image/')) {
        showError('Please select a valid image file.');
        return;
    }

    selectedFile = file;
    const reader = new FileReader();
    
    reader.onload = (e) => {
        previewImage = new Image();
        previewImage.onload = () => {
            previewImageEl.src = e.target.result;
            previewSection.style.display = 'block';
            resultsSection.style.display = 'none';
            updateDetectButton();
        };
        previewImage.src = e.target.result;
    };
    
    reader.readAsDataURL(file);
}

// Update detect button state
function updateDetectButton() {
    detectBtn.disabled = !selectedFile || !apiKeyInput.value.trim();
}

// Camera button click handler
cameraBtn.addEventListener('click', startCamera);

// Capture button click handler
captureBtn.addEventListener('click', captureFromCamera);

// Stop camera button click handler
stopCameraBtn.addEventListener('click', stopCamera);

// Start camera
async function startCamera() {
    try {
        hideError();
        stream = await navigator.mediaDevices.getUserMedia({ 
            video: { 
                facingMode: 'environment', // Use back camera on mobile
                width: { ideal: 1280 },
                height: { ideal: 720 }
            } 
        });
        
        cameraVideo.srcObject = stream;
        videoElement = cameraVideo;
        cameraSection.style.display = 'block';
        previewSection.style.display = 'none';
        resultsSection.style.display = 'none';
        
        // Show camera controls
        const cameraControls = document.querySelector('.camera-controls');
        if (cameraControls) {
            cameraControls.style.display = 'flex';
        }
        cameraBtn.style.display = 'none';
    } catch (err) {
        showError(`Camera access denied: ${err.message}`);
    }
}

// Stop camera
function stopCamera() {
    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        stream = null;
    }
    if (cameraVideo) {
        cameraVideo.srcObject = null;
    }
    cameraSection.style.display = 'none';
    
    // Hide camera controls
    const cameraControls = document.querySelector('.camera-controls');
    if (cameraControls) {
        cameraControls.style.display = 'none';
    }
    cameraBtn.style.display = 'block';
}

// Capture image from camera
function captureFromCamera() {
    if (!videoElement) return;
    
    const canvas = document.createElement('canvas');
    canvas.width = videoElement.videoWidth;
    canvas.height = videoElement.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoElement, 0, 0);
    
    canvas.toBlob((blob) => {
        const file = new File([blob], 'camera-capture.jpg', { type: 'image/jpeg' });
        handleFileSelect(file);
        stopCamera();
    }, 'image/jpeg', 0.95);
}

// Detect button click handler
detectBtn.addEventListener('click', async () => {
    if (!selectedFile || !apiKeyInput.value.trim()) {
        showError('Please select an image and enter your API key.');
        return;
    }

    hideError();
    loading.style.display = 'flex';
    resultsSection.style.display = 'none';

    try {
        const results = await detectDisease(selectedFile, apiKeyInput.value.trim());
        displayResults(results);
    } catch (err) {
        showError(`Detection failed: ${err.message}`);
    } finally {
        loading.style.display = 'none';
    }
});

// Detect disease using Roboflow API
async function detectDisease(imageFile, apiKey) {
    const imageBase64 = await fileToBase64(imageFile);

    // Roboflow Serverless Inference API endpoint
    // Format: https://serverless.roboflow.com/{model_id}?api_key={api_key}
    // Model ID format: "workspace/model:version" or "project/version"
    const encodedModelId = encodeURIComponent(ROBOFLOW_MODEL_ID);
    const url = `${ROBOFLOW_API_URL}/${encodedModelId}?api_key=${apiKey}`;

    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: imageBase64,
    });

    if (!response.ok) {
        const errorText = await response.text();
        let errorMessage = `API Error: ${response.status}`;
        
        if (response.status === 401) {
            errorMessage = 'Invalid API key. Please check your Roboflow API key.';
        } else if (response.status === 404) {
            errorMessage = 'Model not found. Please verify the model ID.';
        } else if (errorText) {
            try {
                const errorData = JSON.parse(errorText);
                errorMessage = errorData.error || errorMessage;
            } catch {
                errorMessage += ` - ${errorText}`;
            }
        }
        
        throw new Error(errorMessage);
    }

    const data = await response.json();
    return data;
}

// Display detection results
function displayResults(results) {
    resultsSection.style.display = 'block';
    
    // Handle different response formats
    let predictions = [];
    if (results.predictions) {
        predictions = results.predictions;
    } else if (Array.isArray(results)) {
        predictions = results;
    } else if (results.detections) {
        predictions = results.detections;
    }
    
    // Draw image with bounding boxes
    const ctx = resultCanvas.getContext('2d');
    const img = new Image();
    
    img.onload = () => {
        // Set canvas size
        resultCanvas.width = img.width;
        resultCanvas.height = img.height;
        
        // Draw image
        ctx.drawImage(img, 0, 0);
        
        // Draw bounding boxes and labels
        if (predictions && predictions.length > 0) {
            predictions.forEach((prediction, index) => {
                // Handle different prediction formats
                const x = prediction.x || prediction.x_center || (prediction.bbox && prediction.bbox.x) || 0;
                const y = prediction.y || prediction.y_center || (prediction.bbox && prediction.bbox.y) || 0;
                const width = prediction.width || (prediction.bbox && prediction.bbox.width) || 0;
                const height = prediction.height || (prediction.bbox && prediction.bbox.height) || 0;
                const confidence = prediction.confidence || prediction.conf || 0;
                const className = prediction.class || prediction.class_name || prediction.name || 'Ganoderma';
                
                // Calculate bounding box coordinates
                const x1 = x - width/2;
                const y1 = y - height/2;
                
                // Draw bounding box
                ctx.strokeStyle = '#667eea';
                ctx.lineWidth = 3;
                ctx.strokeRect(x1, y1, width, height);
                
                // Draw label background
                const labelText = `${className} (${(confidence * 100).toFixed(1)}%)`;
                ctx.font = 'bold 16px Arial';
                const textMetrics = ctx.measureText(labelText);
                const labelWidth = textMetrics.width + 10;
                const labelHeight = 20;
                
                ctx.fillStyle = '#667eea';
                ctx.fillRect(x1, y1 - labelHeight, labelWidth, labelHeight);
                
                // Draw label text
                ctx.fillStyle = 'white';
                ctx.fillText(labelText, x1 + 5, y1 - 5);
            });
        }
    };
    
    img.src = previewImage.src;
    
    // Display detection count and list
    const count = predictions ? predictions.length : 0;
    detectionCount.textContent = count > 0 
        ? `Found ${count} detection${count > 1 ? 's' : ''}` 
        : 'No detections found';
    
    // Display detection details
    detectionsList.innerHTML = '';
    if (predictions && predictions.length > 0) {
        predictions.forEach((prediction, index) => {
            const x = prediction.x || prediction.x_center || (prediction.bbox && prediction.bbox.x) || 0;
            const y = prediction.y || prediction.y_center || (prediction.bbox && prediction.bbox.y) || 0;
            const width = prediction.width || (prediction.bbox && prediction.bbox.width) || 0;
            const height = prediction.height || (prediction.bbox && prediction.bbox.height) || 0;
            const confidence = prediction.confidence || prediction.conf || 0;
            const className = prediction.class || prediction.class_name || prediction.name || 'Ganoderma';
            
            const item = document.createElement('div');
            item.className = 'detection-item';
            item.innerHTML = `
                <strong>Detection ${index + 1}: ${className}</strong>
                <div class="confidence">Confidence: ${(confidence * 100).toFixed(2)}%</div>
                <div class="confidence">Location: (${Math.round(x)}, ${Math.round(y)})</div>
                <div class="confidence">Size: ${Math.round(width)} × ${Math.round(height)}</div>
            `;
            detectionsList.appendChild(item);
        });
    } else {
        const item = document.createElement('div');
        item.className = 'detection-item';
        item.innerHTML = '<strong>No Ganoderma fungus detected in this image.</strong>';
        detectionsList.appendChild(item);
    }
}

// Show error message
function showError(message) {
    error.textContent = message;
    error.style.display = 'flex';
}

// Hide error message
function hideError() {
    error.style.display = 'none';
}

// Initialize
updateDetectButton();

