import os
import cv2
import numpy as np
from openai import OpenAI
from dotenv import load_dotenv

load_dotenv('c:/Users/user/Desktop/ご縁ガール/.env')

FFMPEG_EXE = r'C:\Users\user\AppData\Local\Programs\Python\Python313\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v7.1.exe'

def generate_voice(text, output_path):
    print(f"[1/4] Generating AI voice: {text[:20]}...")
    client = OpenAI(api_key=os.getenv('OPENAI_API_KEY'))
    response = client.audio.speech.create(
        model='tts-1',
        voice='nova',
        input=text
    )
    response.stream_to_file(output_path)
    print(f"      Voice saved to {output_path}")

if __name__ == '__main__':
    print("Hybrid composer initialized.")
