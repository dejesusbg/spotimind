<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/wordmark-dark.svg">
    <img src="design/wordmark.svg" width="420" alt="spotimind">
  </picture>
</h1>

<p align="center"><b>Find songs that feel alike.</b><br>Matched by how a brain would respond to them, not by tempo or genre.</p>

<p align="center">
  <img src="docs/screenshot.png" width="640" alt="Spotimind with Laufey’s How I Get at 1:55. A large 3D brain, coloured by predicted response, sits between two lists: songs that feel alike and songs that sound alike. Under it, a map shows how 8 brain networks respond over the whole song.">
</p>


Spotimind plays your songs next to a 3D brain, and finds the ones a brain is predicted to respond to in the same way. It runs on
your laptop, with your own music.

## What you can do

- Press play and watch the brain light up with the song, second by second.
- See the whole song as a map of 8 brain networks, second by second. Click anywhere on it to jump there.
- Get two lists of similar songs, one on each side of the brain: the ones that feel alike (the most similar brain response), and the ones that simply sound alike.
- Compare two songs: their brain responses, one under the other.
- Ask why two songs match. Gemini explains it using only the computed numbers.

## Why

> **Songs that feel alike, not songs that match on paper.**
>
> Streaming apps decide two songs are alike from numbers like tempo, energy or who sings them. That's how you end up with songs
> that match on paper and feel nothing alike.
>
> I wanted to try the opposite: ask a model of the human brain how it would react to each song, second by second, and match songs
> by *that*.

The model is Meta's [TRIBE v2](https://github.com/facebookresearch/tribev2). It predicts brain activity from audio, without a scanner.

## What I found

I ran it on 101 of my own songs: 38 minutes on a free T4, no failures.

- **The raw sound mostly finds the same artist.** Laufey's *How I Get* gets three more Laufey songs as its audio neighbors.
- **The brain view crosses artists and languages.** The same song's brain neighbors are Olivia Rodrigo's *traitor* and *drivers license*, and Chase Elliott's *unless you leave*.
- **The two views overlap, but not much.** On average only 2.3 of a song's top-10 neighbors show up in both lists (10 would be identical, about 1 would be pure chance). 84% of the brain view's top-5 matches are songs the audio view doesn't suggest.
- **The raw audio keeps recommending the same artist.** A song's single closest audio match is by the same artist half the time (50%). In the brain view that drops to 10%.

<p align="center">
  <img src="docs/neighbors.png" width="640" alt="Spotimind comparing How I Get with Olivia Rodrigo’s traitor. The map shows both songs’ brain responses, one under the other, and a panel on the right explains why they might match.">
</p>

## Get Spotimind

You need:

- [uv](https://docs.astral.sh/uv/) and Node 20 or later.
- A Google account, to run the model for free on Colab. You only need it for your own songs.

**To look around first,** with made-up songs:

```sh
git clone https://github.com/dejesusbg/spotimind.git && cd spotimind
uv run --with numpy --with nilearn --with nibabel scripts/make_mock_data.py
cd backend && SPOTIMIND_DATA_DIR=../mock/data SPOTIMIND_AUDIO_DIR=../mock/audio uv run uvicorn app.main:app --port 8000
```

In a second window, from the `spotimind` folder:

```sh
cd frontend && npm install && npm run dev
```

Open [localhost:3000](http://localhost:3000). An orange **Mock data** badge reminds you it isn't the real thing.

**With your own songs:**

1. Put your mp3s in Google Drive, in `MyDrive/spotimind/audio/`.
2. Open [`notebooks/01_embed_catalog.ipynb`](notebooks/01_embed_catalog.ipynb) in Colab, and pick **Runtime → Change runtime type → T4 GPU**.
3. Run the install cell. It restarts on purpose, so carry on with the next one.
4. Connect Drive. If the popup fails, use **Files → Mount Drive**.
5. Run the rest. The last cell downloads `spotimind_data.zip`.
6. Back on your computer, in the `spotimind` folder:

   ```sh
   unzip -o ~/Downloads/spotimind_data.zip -d data
   uv run --with nilearn --with nibabel scripts/export_mesh.py --out data/mesh
   cp /path/to/your/mp3s/*.mp3 audio/
   ```

7. Start it with `cd backend && uv run uvicorn app.main:app --port 8000`, and `cd frontend && npm run dev` in a second window.

## Can you trust it?

- It's an average brain, not yours. It says nothing about your taste.
- The model wasn't trained on music. It learned from people watching movies and listening to audiobooks.
- It's slow and blurry: about one reading per second. Trust the shape of a song, not single beats.
- "Similar predicted brain response" is a guess at "feels alike", not a measurement. The list by sound is there to keep it honest.
- Explanations are labelled *interpretation, not a measurement*, because that's what they are.

## Questions

**Do I need a powerful computer?** No. The heavy part runs once on Colab. After that, your laptop is enough.

**What if Colab disconnects?** Run it again. Every finished song is saved, so it picks up where it stopped.

**How do I add songs later?** Put the new mp3s in `MyDrive/spotimind/audio` and in `audio/`, run the notebook again and unzip again.

**How do I turn on "Why?"** Create `backend/.env` with the line `GEMINI_API_KEY=your-key` ([get one here](https://aistudio.google.com/apikey)).
Without a key, the button is just disabled.

**Does it upload my music?** Your songs go to your own Google Drive, so Colab can read them. They're never added to this repository. "Why?" sends Gemini the
titles, the artists and the numbers of two songs, never the audio.

**Can I sell something made with it?** Not with TRIBE v2, which is [non-commercial](https://creativecommons.org/licenses/by-nc/4.0/). The code in this repository is MIT, but the
model and what it predicts aren't.

## Want to help?

You can [see how it works inside](docs/details.md), or [open an issue](https://github.com/dejesusbg/spotimind/issues) if something breaks.

[Every file and endpoint](docs/DATA_CONTRACT.md) · Inspired by [Reeled In](https://github.com/sxnnywu/reeled-in) · [MIT license](LICENSE)
