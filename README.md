# PracticeMatch

PracticeMatch helps students practise transferring an algorithm to a new situation. Paste a problem you have tried and the app recommends an original exercise that uses the same technique. Attempt the exercise, reveal a hint or the connection, and save your reasoning in a personal notebook.

## Run the project

**Quick start.** Extract the project folder if you received the ZIP, then open `index.html` in your browser. All application assets and training examples are included. Matching works offline.

**Local server.** For a consistent browser address when you return to your notebook, open a terminal in the project folder and run the following with Node.js 18 or later installed.

```sh
npm start
```

Visit **http://127.0.0.1:4173**. On Windows PowerShell you can also run `node server.js` directly. The project has zero third-party package dependencies. Use Ctrl+C to stop the server.

## Try a two-minute demo

1. Select **Maze route**, then read the recommended exercise. Pick **Try another match** to explore other stories that use the same idea.
2. Under **Try this example**, enter an answer and select **Check answer**. You can retry, open the worked answer, or reveal the shared technique. Scheduling-by-dependency examples accept any order that meets the listed requirements.
3. Choose **Save to notebook** and open **My notebook**. Write a note and mark the exercise solved. Refresh the page to see your progress.
4. Choose **Find practice**, then open **Explore the problem bank**. Selecting a title uses that exercise as a starting point for finding another.

The notebook stores data in the current browser under the address you used. Use the same browser and address to revisit it. Direct-file mode and the local server have separate notebooks. Unsaving hides a card and preserves its notes for the next time you save it. If storage is unavailable, the app shows a message and keeps the notebook in memory for the session.

## The matching model

The collection has 32 original English-language exercises, four per technique. It covers breadth-first search, sliding windows, binary search on the answer, greedy interval scheduling, union-find, Dijkstra’s algorithm, topological sorting, and prefix sums.

1. **Train on 234 labelled texts.** The training set includes 74 bank references, 128 additional examples of supported techniques, and 32 examples of unsupported requests. One label represents each technique and a ninth represents outside requests.
2. **Learn semantic distinctions.** The trainer averages pretrained 64-dimensional English WordPiece embeddings and fits a new class-balanced logistic regression head with L2 regularization. It uses 450 full-batch gradient updates. The pretrained embeddings stay fixed. [Model2Vec source model](https://huggingface.co/minishlab/potion-base-2M)
3. **Export for offline inference.** The trainer folds standardization and the learned head into nine scores for each of 27,440 token pieces, then quantizes them. This makes the semantic model roughly 540 KB. The browser tokenizes the student's text, averages its projected scores and applies softmax.
4. **Combine the evidence.** A second classifier and nearest-example search use words, synonyms and word pairs from the labelled bank and training prompts. This lexical component receives 85% of the blended score, and the semantic head receives 15%. The decision also considers evidence for the outside category, minimum lexical support, and the gap between the top two labels. Specific constraint checks cover equal-cost routes and mutable range data. Unclear inputs can trigger a follow-up about move costs or query endpoints.
5. **Select a practice exercise.** Within the predicted technique, exclude the source exercise and prefer a different story. The student controls when to reveal the connection. Hints, worked answers, saved notes and evaluation prompts stay outside the training inputs.

Vocabulary overlap still matters. Negation, ambiguous prompts, and unsupported algorithms can lead to incorrect suggestions. The technique-level match also permits variations within a family, such as fixed-size and variable-size sliding windows.

### Reproduce the trained model

The app already includes the trained artifact. To fit it again, download these two files from the pinned revision into a directory named `weights`. The trainer verifies both SHA-256 checksums before fitting. [Model weights](https://huggingface.co/minishlab/potion-base-2M/resolve/389b9f6/model.safetensors) · [Tokenizer](https://huggingface.co/minishlab/potion-base-2M/resolve/389b9f6/tokenizer.json)

```sh
node train.js weights
```

The default output is `trained-model.js`. Supply a second path to export elsewhere. Training uses Node.js and runs on CPU. The script checks that predictions from the quantized export stay close to the fitted classifier's outputs. The included file has a maximum probability difference of 0.030 on the training texts. The upstream license is in `MODEL-LICENSE.txt`.

## Test and evaluate

```sh
node --test test.js
node evaluate.js
node evaluate.js --holdout
node evaluate.js --holdout --details
```

The 40-prompt development set was used to choose the blend and rejection settings. PracticeMatch 1.2 makes 39 correct decisions there. A separate 64-prompt set contains six queries per supported technique and sixteen outside requests. It was written before fitting and is excluded from training. Its first aggregate result was viewed before adding the final constraints for routing and mutable data. The constraints came from separate manual spot checks.

| On the 64-prompt set | Correct technique (of 48) | Wrong technique | Unanswered | Correct rejections (of 16) | Correct decisions |
| --- | ---: | ---: | ---: | ---: | ---: |
| Keyword overlap | 12 | 2 | 34 | 11 | 23/64 |
| PracticeMatch 1.1 | 23 | 2 | 23 | 7 | 30/64 |
| PracticeMatch 1.2 | 36 | 4 | 8 | 13 | 49/64 |

All benchmark prompts are author-written. Correct decisions count a correct technique on a supported prompt or a rejection on an outside prompt. The comparison measures the complete update, including the expanded data and new rejection logic. Real student wording and the usefulness of the particular exercise still need independent evaluation.

## Make your own version

- **problems.js** contains the techniques and exercises. Add a title, a complete problem, and a hint to the appropriate group. Keep existing titles and technique IDs stable because the notebook uses them to identify saved work.
- **examples.js** holds a concrete answer check for each exercise, keyed by its technique ID and title. Numeric checks accept signed integers. For ordering checks, supply one valid order and the required precedence pairs. These examples stay outside the matching model's training data.
- **training-data.js** holds labelled examples. **train.js** fits and exports the semantic head, **semantic.js** scores it, and **matcher.js** combines it with the lexical classifier. **evaluate.js** compares versions on **evaluation.json** and **holdout.json**.
- **index.html**, **styles.css**, and **app.js** form the interface. **notebook.js** handles local storage and **server.js** serves the browser files.

For a course-specific version, start with problems you wrote for one unit. Include pairs that share a method but use different vocabulary, and near misses that sound alike but require different methods.
