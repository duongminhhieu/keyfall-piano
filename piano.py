"""Piano note and pedal decoding for the optional Kong CRNN ONNX model.

Inputs are 10 seconds at 16 kHz. Keep the central eight seconds of
each prediction to avoid duplicate events at window boundaries.
"""
import hashlib
from pathlib import Path
import numpy as np
import onnxruntime as ort

MODEL = Path(__file__).parent / '.venv' / 'piano_crnn.onnx'
SHA256 = '743cf9fc88d1c24e5d4cc7a47ba55abd5c52c8623274355d79a981955fbbea99'
SESSION = None


def infer(audio):
    global SESSION
    if SESSION is None:
        with MODEL.open('rb') as f:
            if hashlib.file_digest(f, 'sha256').hexdigest() != SHA256:
                raise ValueError('Piano model checksum mismatch.')
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = 5
        opt.inter_op_num_threads = 1
        opt.graph_optimization_level = ort.GraphOptimizationLevel.ORT_DISABLE_ALL
        SESSION = ort.InferenceSession(str(MODEL), sess_options=opt,
                                       providers=['CPUExecutionProvider'])
    padded = np.pad(audio, (16000, 160000))
    for i in range(0, len(audio), 128000):
        output = SESSION.run(['reg_onset','reg_offset','frame','velocity',
                              'pedal_onset','pedal_offset','pedal_frame'],
                             {'audio': padded[None, i:i+160000]})
        yield np.concatenate(output, axis=-1)[0, 100:900].copy()


def peaks(values, threshold, radius):
    # Compare against neighbours without wrapping the recording's edges.
    mask = values > threshold
    for delta in range(1, radius + 1):
        mask[delta:] &= values[delta:] > values[:-delta]
        mask[:-delta] &= values[:-delta] >= values[delta:]
    return np.flatnonzero(mask)


def pedal_intervals(data, duration):
    """Use frame hysteresis, plus release peaks for very short re-pedalling."""
    on, off, held = data[:, -3:].T
    release = set(peaks(off, .57, 4))
    down = None
    result = []
    for i, p in enumerate(held):
        if down is not None and (i in release or p < .31):
            if i - down >= 13:
                result.append([round(down/100, 2), round(i/100, 2)])
            down = None
        elif down is None and p >= .59 and (not result or i/100 >= result[-1][1]+.065):
            # Estimate the start from a neighbouring onset if the frame lags.
            a = max(0, i-4)
            j = a + int(np.argmax(on[a:i+1]))
            down = j if on[j] > .45 and (not result or j/100 >= result[-1][1]+.065) else i
    if down is not None and duration-down/100 >= .13:
        result.append([down/100, round(duration, 3)])
    return result


def decode(windows, duration, title=''):
    data = np.concatenate(list(windows))[:int(np.ceil(duration*100))]
    notes = []
    for k in range(88):
        on, off, frame, velocity = data[:, k:352:88].T
        starts = peaks(on, .34, 3)
        ends = peaks(off, .32, 3)
        for j, start in enumerate(starts):
            start = int(start)
            limit = min(start+800, int(starts[j+1]) if j+1 < len(starts) else len(on))
            if limit-start < 4 or frame[start:limit][:8].max() < .26:
                continue
            # Estimate key-up separately from resonating strings.
            end = start + 3
            while end < limit and frame[end] >= .25:
                end += 1
            pos = np.searchsorted(ends, start+4)
            if pos < len(ends) and ends[pos] <= min(limit,end+7):
                keyup = int(ends[pos])
                if keyup >= end-10 or off[keyup] > .56:
                    end = keyup
            length = min(duration-start/100, (end-start)/100)
            if length >= .04:
                notes.append([k+21, start/100, round(length,3),
                              int(np.clip(velocity[start]*128, 12, 127)),round(float(on[start]),3)])
    if not notes:
        raise ValueError('Không tìm thấy nốt piano rõ. Hãy thử bản thu piano solo.')
    return dict(notes=sorted(notes,key=lambda n:(n[1],n[0])), duration=round(duration,3),
                title=title, pedals=pedal_intervals(data, duration), engine='piano-v1')
