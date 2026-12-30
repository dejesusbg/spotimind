# How Spotimind works inside

[Back to the README](../README.md)

## Pipeline

1. **Prediction.** Each song (capped at 5 min) goes through TRIBE v2 with audio only: `[seconds, 20,484 points on the cortex]`. The first 3 s and last 2 s are dropped because the model is unreliable at the edges of any input.
2. **Regions and networks.** The points are averaged into 400 brain regions ([Schaefer 2018](https://github.com/ThomasYeoLab/CBIG/tree/master/stable_projects/brain_parcellation/Schaefer2018_LocalGlobal)), grouped into Yeo's 7 networks, plus auditory cortex split out using the Destrieux atlas. Every value is a plain average, and every assumption is written down in `data/networks.json`.
3. **Fingerprint.** Each song becomes 928 numbers: the mean and spread of every region, plus the shape of each network over 16 slices of the song. Features are compared across the whole catalog, not per song, so differences between songs survive.
4. **Audio baseline.** The same Wav2Vec-BERT features TRIBE listens with, averaged over the song (2,048 numbers).
5. **Matching.** Cosine similarity with NumPy. No database, no vector store, just files.

## Stack

- **Colab** notebooks for the GPU part: TRIBE v2, nilearn, nibabel.
- **FastAPI** backend that loads everything into memory: neighbors, a binary timeline endpoint, audio streaming with seeking, embedded cover art, and Gemini via the Google GenAI SDK. 25 pytest tests run against generated mock data.
- **Next.js 16** with **react-three-fiber**: the cortex recolors every frame from typed arrays, with no allocations in the render loop. Its shape is finer than the predictions (fsaverage6, partly inflated), but each of the 400 regions has one colour. The brain and the response map under it, which is also the seek bar, share one colour scale.

```
notebooks/   00_phase0_feasibility (what TRIBE actually outputs, speed, sanity checks), 01_embed_catalog
scripts/     export_mesh.py, make_mock_data.py, atlas.py
backend/     FastAPI app + tests
frontend/    Next.js app
docs/        DATA_CONTRACT.md: every file and endpoint, the single source of truth
```

## Known issues

- TRIBE predicts in 100-second windows with no overlap, so there's a small jump at 1:40 and 3:20 into a song.
- The left/right order of TRIBE's output was checked indirectly (the two hemispheres respond almost identically, r = 0.97), not confirmed by the TRIBE repo.
- Five superior-temporal regions overlap auditory anatomy but stay in Yeo's default network, because only somatomotor regions are moved to auditory.
