# SCAMERN ML Dataset Folder

Place the EMSCAD dataset file (`fake_job_postings.csv`) in this directory, then run:

```bash
cd ml_service
python train_model.py --data data/fake_job_postings.csv --out artifacts
```

Large dataset CSV files in this folder are ignored by Git via `.gitignore` (`ml_service/data/*.csv`).
