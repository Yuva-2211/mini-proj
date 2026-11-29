# SMART TOUCH model training report

Dataset: UCI dataset 358, `40` participants (15 healthy, 25 PWP).
Task: static spiral records only (Test ID 0); one sample per participant.
Preprocessing: XY normalized by bounding-box diagonal; temporal features resampled to 50 Hz; CNN/LSTM inputs resampled to 32 positions by path length.

Evaluation: stratified 5-fold participant-level cross-validation. Every participant appears in exactly one held-out fold. Scores below are estimates from a very small research cohort; they are not clinical validation.

| Model | Sensitivity | Specificity | F1 | Accuracy | Held-out participants |
|---|---:|---:|---:|---:|---:|
| Logistic Regression | 88.0% | 40.0% | 78.6% | 70.0% | 40 |
| Random Forest | 64.0% | 46.7% | 65.3% | 57.5% | 40 |
| SVM (RBF feature map) | 84.0% | 40.0% | 76.4% | 67.5% | 40 |
| 1D CNN | 100.0% | 0.0% | 76.9% | 62.5% | 40 |
| LSTM | 100.0% | 0.0% | 76.9% | 62.5% | 40 |
| Mean-probability ensemble | 96.0% | 33.3% | 81.4% | 72.5% | 40 |
Selected by raw accuracy: **ensemble** (72.5%). Majority-class baseline: 62.5% (25 of 40 participants).

## Limits

- The ensemble achieved only 33.3% specificity in this participant-held-out evaluation. It incorrectly matched many healthy participants to the PWP cohort in this sample.
- The CNN and LSTM each had 0% specificity and classified every held-out healthy participant as PWP at the 0.5 threshold. These models are exploratory comparisons only.
- The source cohort contains only 40 people: 25 people with Parkinson’s disease and 15 healthy controls. It is not representative of the broader causes of motor-control differences.
- These metrics come from participant-level folds inside this single dataset; they do not show how the model will perform on new clinics, ages, devices, or phone touch input.
- CNN and LSTM are exploratory on this small sample and are highly susceptible to overfitting. Their inclusion does not establish an advantage.
- This model is a research cohort comparison only. It is not suitable for diagnosis, treatment, emergency triage, or clinical use.
- The project’s touchscreen tasks capture finger input while the training data came from a pressure-sensitive graphics tablet and stylus. Domain transfer has not been validated.

## Reproduce

`python3 train_models.py --dataset '/path/to/improved+spiral+test+using+digitized+graphics+tablet+for+monitoring+parkinson+s+disease.zip' --pickle-output smart_touch_models.pkl --report training_report.md`

Citation: Kursun, O. (2013). *Improved Spiral Test Using Digitized Graphics Tablet for Monitoring Parkinson’s Disease*. UCI Machine Learning Repository. DOI: 10.24432/C5HW3N. CC BY 4.0.
