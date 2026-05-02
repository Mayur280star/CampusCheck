"""
Voice Recognition Pipeline using Resemblyzer.
Provides voice embedding extraction and speaker identification.
"""
import numpy as np
import io
import librosa
from resemblyzer import VoiceEncoder, preprocess_wav
from typing import Optional, List, Dict, Tuple
import streamlit as st


# =========================
# 🔹 LOAD VOICE ENCODER
# =========================
@st.cache_resource
def load_voice_encoder() -> VoiceEncoder:
    """
    Load Resemblyzer voice encoder model.
    """
    return VoiceEncoder()


# =========================
# 🔹 EXTRACT VOICE EMBEDDING
# =========================
def get_voice_embedding(audio_bytes: bytes) -> Optional[np.ndarray]:
    """
    Extract voice embedding from audio bytes.
    
    Args:
        audio_bytes: Raw audio file bytes (WAV/MP3)
        
    Returns:
        NumPy embedding array or None on error
    """
    try:
        encoder = load_voice_encoder()

        # Load audio using librosa
        audio, sr = librosa.load(io.BytesIO(audio_bytes), sr=16000)
        
        # Preprocess for Resemblyzer
        wav = preprocess_wav(audio)
        
        # Get embedding
        embedding = encoder.embed_utterance(wav)
        
        return np.array(embedding)

    except Exception as e:
        st.error(f"Voice extraction error: {e}")
        return None


def get_voice_embedding_from_array(audio_array: np.ndarray) -> Optional[np.ndarray]:
    """
    Extract voice embedding from numpy audio array.
    
    Args:
        audio_array: NumPy audio array (1D)
        
    Returns:
        NumPy embedding array or None on error
    """
    try:
        encoder = load_voice_encoder()
        
        # Normalize audio if needed
        if audio_array.max() > 1.0:
            audio_array = audio_array / 32768.0
        
        # Preprocess and embed
        wav = preprocess_wav(audio_array)
        embedding = encoder.embed_utterance(wav)
        
        return np.array(embedding)

    except Exception as e:
        st.error(f"Voice extraction error: {e}")
        return None


# =========================
# 🔹 IDENTIFY SPEAKER
# =========================
def identify_speaker(
    new_embedding: np.ndarray,
    candidates: Dict[str, List[float]],
    threshold: float = 0.65
) -> Optional[str]:
    """
    Identify speaker from voice embedding.
    
    Args:
        new_embedding: Current voice embedding
        candidates: Dict of {worker_id: embedding}
        threshold: Minimum similarity score (0-1)
        
    Returns:
        worker_id or None if no match
    """
    if new_embedding is None or not candidates:
        return None

    new_embedding = np.array(new_embedding)
    
    best_id = None
    best_score = -1.0

    for worker_id, stored_emb in candidates.items():
        if stored_emb is None:
            continue

        stored_emb = np.array(stored_emb)
        
        # Cosine similarity (dot product of normalized vectors)
        similarity = np.dot(new_embedding, stored_emb)
        
        if similarity > best_score:
            best_score = similarity
            best_id = worker_id

    if best_score >= threshold:
        return best_id

    return None


# =========================
# 🔹 PREDICT WORKER BY VOICE
# =========================
def predict_worker_by_voice(
    audio_bytes: bytes,
    threshold: float = 0.65
) -> Optional[str]:
    """
    Main function to identify worker by voice.
    
    Args:
        audio_bytes: Raw audio file bytes
        threshold: Minimum similarity score (0-1)
        
    Returns:
        worker_id or None
    """
    # Extract embedding from audio
    new_embedding = get_voice_embedding(audio_bytes)
    
    if new_embedding is None:
        return None
    
    # Get all registered voice embeddings
    from src.database.db import get_all_worker_voice_embeddings
    candidates = get_all_worker_voice_embeddings()
    
    # Identify speaker
    return identify_speaker(new_embedding, candidates, threshold)


# =========================
# 🔹 EXTRACT EMBEDDING FOR STORAGE
# =========================
def extract_voice_embedding_for_storage(audio_bytes: bytes) -> Optional[List[float]]:
    """
    Extract voice embedding for database storage.
    
    Args:
        audio_bytes: Raw audio file bytes
        
    Returns:
        List of floats or None
    """
    embedding = get_voice_embedding(audio_bytes)
    
    if embedding is not None:
        return embedding.tolist()
    
    return None


# =========================
# 🔹 BULK AUDIO PROCESSING
# =========================
def process_bulk_audio(
    audio_bytes: bytes,
    threshold: float = 0.65
) -> Dict[str, int]:
    """
    Process long audio and identify multiple speakers.
    
    Args:
        audio_bytes: Raw audio bytes
        threshold: Minimum similarity score
        
    Returns:
        Dict of {worker_id: segment_count}
    """
    try:
        encoder = load_voice_encoder()
        
        # Load audio
        audio, sr = librosa.load(io.BytesIO(audio_bytes), sr=16000)
        
        # Split into voice segments
        segments = librosa.effects.split(audio, top_db=30)
        
        # Get candidates
        from src.database.db import get_all_worker_voice_embeddings
        candidates = get_all_worker_voice_embeddings()
        
        results = {}
        
        for start, end in segments:
            # Skip very short segments (< 0.5 seconds)
            if (end - start) < sr * 0.5:
                continue
            
            segment_audio = audio[start:end]
            wav = preprocess_wav(segment_audio)
            
            embedding = encoder.embed_utterance(wav)
            
            worker_id = identify_speaker(embedding, candidates, threshold)
            
            if worker_id:
                results[worker_id] = results.get(worker_id, 0) + 1
        
        return results

    except Exception as e:
        st.error(f"Bulk audio processing error: {e}")
        return {}


# =========================
# 🔹 VALIDATE AUDIO QUALITY
# =========================
def validate_audio_quality(audio_bytes: bytes) -> Tuple[bool, str]:
    """
    Validate audio quality for voice recognition.
    
    Args:
        audio_bytes: Raw audio bytes
        
    Returns:
        (is_valid, message)
    """
    try:
        # Load audio
        audio, sr = librosa.load(io.BytesIO(audio_bytes), sr=16000)
        
        # Check duration (need at least 1.5 seconds)
        duration = len(audio) / sr
        if duration < 1.5:
            return False, f"Audio too short ({duration:.1f}s). Need at least 1.5s."
        
        # Check for silence (RMS should be above threshold)
        rms = np.sqrt(np.mean(audio**2))
        if rms < 0.01:
            return False, "Audio is too quiet or silent."
        
        # Check for clipping
        if np.max(np.abs(audio)) > 0.95:
            return False, "Audio is clipping. Please speak at normal volume."
        
        return True, "Audio quality OK"

    except Exception as e:
        return False, f"Error reading audio: {e}"


# =========================
# 🔹 GET AUDIO DURATION
# =========================
def get_audio_duration(audio_bytes: bytes) -> Optional[float]:
    """
    Get duration of audio in seconds.
    
    Args:
        audio_bytes: Raw audio bytes
        
    Returns:
        Duration in seconds or None
    """
    try:
        audio, sr = librosa.load(io.BytesIO(audio_bytes), sr=16000)
        return len(audio) / sr
    except Exception:
        return None
