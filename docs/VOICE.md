# Gian AI Voice

Upstream: https://github.com/myshell-ai/OpenVoice (V2, MIT). Use official upstream, pin reviewed revision and verify model/dependency licenses before deployment. Italian is not natively supported by V2: evaluate Italian base TTS and tone-color conversion with actual listening tests.

Pipeline: microphone -> Groq Whisper (free quota only) -> authenticated multimodel router -> Italian TTS -> local OpenVoice V2 converter -> audio playback. Run voice service locally initially; no paid compute or public unauthenticated endpoint. Use private authenticated transport for remote access. Reference recording and speaker embeddings must remain outside Git, encrypted/private, accessible only to owner or authorized service; provide deletion and revocation. Label generated voice as synthetic. Do not expose arbitrary voice generation to public users before abuse controls. No secret values in repository.

Owner consent provided for own voice. Await actual reference audio and local runtime access. No clone generated, dependencies installed, or deployment tested yet.
