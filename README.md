# SMART TOUCH

A small, responsive touchscreen prototype for a guided spiral task. It processes pointer paths in the browser, runs the trained research comparison model, and stores session summaries in a SQLite database on this device.

## Open the app

From this folder, start the local app and database server:

```sh
python3 server.py
```

Then open `http://127.0.0.1:8001` in a browser. The server creates `smart_touch.db` automatically using Python's built-in SQLite support and listens only on this device. It loads the trained models from `smart_touch_models.pkl`; predictions run in Python through `/api/predict`. The app must be opened through `server.py` for model predictions.

## Deploy on Render

Push this folder to a GitHub repository, then create a Render Blueprint from that repository. Render reads `render.yaml`, starts `server.py` on its assigned port, and checks `/healthz`; startup stops if the pickle file is missing or does not contain all five models. The deployed app asks the Python server to calculate each prediction from `smart_touch_models.pkl`.

Render mode keeps session summaries in each visitor's browser and disables the shared SQLite API, so one visitor cannot read or replace another visitor's history. Local runs continue to use SQLite. Render's filesystem is ephemeral by default, so a server-side SQLite database would need persistent storage to survive redeploys.

## Activity

- Spiral tracing: trajectory features and the research ensemble are available for this task.

In local app mode, session summaries are stored in `smart_touch.db`. Touch coordinates and drawings are not stored in SQLite or uploaded. Direct-file and Render modes use browser-local storage; browser data from a different origin does not migrate automatically. Remove `smart_touch.db` to erase local database history.

## Training data and models

`smart_touch_models.pkl` is written from the ZIP archive supplied for this project: the UCI Machine Learning Repository's *Improved Spiral Test Using Digitized Graphics Tablet for Monitoring Parkinson's Disease* (dataset 358, DOI `10.24432/C5HW3N`, CC BY 4.0). It is a Python pickle bundle containing trained parameters for Logistic Regression, Random Forest, SVM, CNN, and LSTM, along with preprocessing and evaluation metadata. The trainer uses static spiral records (test ID 0), one record per participant: 15 healthy controls and 25 people with Parkinson's disease. JSON and JavaScript model exports are not used by the app.

The trainer evaluates Logistic Regression, Random Forest, an RBF-feature SVM, a 1D CNN, and an LSTM, then stores a mean-probability ensemble in the pickle. It normalizes drawing coordinates and resamples time features to 50 Hz to reduce the effect of different point-sampling intervals. The evaluation in `training_report.md` uses stratified five-fold participant-level cross-validation. The report contains the measured results from this dataset; no example metrics were copied from a reference table.

The measured ensemble specificity was only 33.3%; both CNN and LSTM had 0% specificity in held-out folds. The app therefore labels its model output as an experimental cohort comparison and warns against interpreting it as personal risk. These results are not suitable for screening or medical use.

The highest cross-validation accuracy in the current run is the five-model ensemble at 72.5%; the highest single model is Logistic Regression at 70.0%. The ensemble specificity is only 33.3%, so the accuracy alone is misleading and is not evidence of clinical performance.

To retrain with the original archive:

```sh
python3 train_models.py \
  --dataset "/path/to/improved+spiral+test+using+digitized+graphics+tablet+for+monitoring+parkinson+s+disease.zip" \
  --pickle-output smart_touch_models.pkl \
  --report training_report.md
```

## Limits

This is an educational research prototype, not a medical device. The source cohort has only 40 participants and does not represent the many different reasons someone may experience motor-control difficulties. The dataset was recorded with a pressure-sensitive graphics tablet and stylus; the app accepts finger input on phones/tablets. The model has not been externally or clinically validated, calibrated for personal risk, or validated across devices. CNN and LSTM results are exploratory and especially prone to overfitting on this sample. Do not use the output for diagnosis, treatment, or urgent decisions. Sudden neurological symptoms require immediate medical attention.

### Citation

Kursun, O. (2013). *Improved Spiral Test Using Digitized Graphics Tablet for Monitoring Parkinson's Disease*. UCI Machine Learning Repository. https://doi.org/10.24432/C5HW3N.
