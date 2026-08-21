import os
import datetime
from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import create_engine, Column, Integer, String, Float, DateTime
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session

# Initialize FastAPI App
app = FastAPI(
    title="Project Aurum Valuation & Routing Engine",
    description="Engine for sorting electronic waste and generating environmental credits.",
    version="1.0.0"
)

# Enable CORS for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# SQLite Database Setup
DATABASE_URL = "sqlite:///./aurum_ledger.db"
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# SQLAlchemy Model
class WasteTransaction(Base):
    __tablename__ = "waste_ledger"

    id = Column(Integer, primary_key=True, index=True)
    timestamp = Column(DateTime, default=datetime.datetime.now)
    object_class = Column(String, index=True)
    weight = Column(Float)
    bin = Column(String)
    yield_category = Column(String)
    pmdi_value = Column(Float)
    carbon_credit = Column(Float)

# Create Database tables
Base.metadata.create_all(bind=engine)

# Pydantic Schemas
class EvaluationRequest(BaseModel):
    object_class: str
    weight: float

# Precious Metal Density Index (PMDI) & Routing Map
PMDI_MAP = {
    # High Yield - Gold, Silver, Palladium recovery (Hydrometallurgy)
    "cell phone": {"yield": "High", "pmdi": 0.92, "bin": "BIN_A", "process": "Hydrometallurgy"},
    "laptop": {"yield": "High", "pmdi": 0.88, "bin": "BIN_A", "process": "Hydrometallurgy"},
    
    # Medium Yield - Copper, Tin, Nickel recovery (Smelting)
    "keyboard": {"yield": "Medium", "pmdi": 0.55, "bin": "BIN_B", "process": "Smelting"},
    "tv": {"yield": "Medium", "pmdi": 0.48, "bin": "BIN_B", "process": "Smelting"},
    "remote": {"yield": "Medium", "pmdi": 0.42, "bin": "BIN_B", "process": "Smelting"},
}

DEFAULT_MAPPING = {"yield": "Low", "pmdi": 0.12, "bin": "BIN_C", "process": "Shredding"}

# DB Dependency
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

@app.post("/evaluate_board")
def evaluate_board(payload: EvaluationRequest, db: Session = Depends(get_db)):
    # Standardize input class
    cls = payload.object_class.lower().strip()
    
    # Retrieve mapping or fall back to default plastic/low-yield e-waste
    info = PMDI_MAP.get(cls, DEFAULT_MAPPING)
    
    # Calculate carbon credits based on weight, PMDI, and offset coefficient (0.0005 credits per gram of high/med yield)
    carbon_credit_value = round(payload.weight * info["pmdi"] * 0.0005, 4)
    
    # Create database transaction record
    new_txn = WasteTransaction(
        object_class=payload.object_class,
        weight=round(payload.weight, 2),
        bin=info["bin"],
        yield_category=info["yield"],
        pmdi_value=info["pmdi"],
        carbon_credit=carbon_credit_value,
        timestamp=datetime.datetime.now()
    )
    
    db.add(new_txn)
    db.commit()
    db.refresh(new_txn)
    
    return {
        "id": new_txn.id,
        "timestamp": new_txn.timestamp.isoformat(),
        "object_class": new_txn.object_class,
        "weight": new_txn.weight,
        "bin": new_txn.bin,
        "yield_category": new_txn.yield_category,
        "pmdi_value": new_txn.pmdi_value,
        "carbon_credit": new_txn.carbon_credit,
        "process": info["process"]
    }

@app.get("/history")
def get_history(db: Session = Depends(get_db)):
    transactions = db.query(WasteTransaction).order_by(WasteTransaction.id.desc()).all()
    return [
        {
            "id": t.id,
            "timestamp": t.timestamp.isoformat(),
            "object_class": t.object_class,
            "weight": t.weight,
            "bin": t.bin,
            "yield_category": t.yield_category,
            "pmdi_value": t.pmdi_value,
            "carbon_credit": t.carbon_credit
        } for t in transactions
    ]

@app.delete("/history")
def clear_history(db: Session = Depends(get_db)):
    db.query(WasteTransaction).delete()
    db.commit()
    return {"message": "Ledger history cleared successfully"}

@app.get("/stats")
def get_stats(db: Session = Depends(get_db)):
    transactions = db.query(WasteTransaction).all()
    total_count = len(transactions)
    total_weight = sum(t.weight for t in transactions)
    total_carbon = sum(t.carbon_credit for t in transactions)
    
    # Bin-wise breakdown
    bin_stats = {
        "BIN_A": {"count": 0, "weight": 0.0},
        "BIN_B": {"count": 0, "weight": 0.0},
        "BIN_C": {"count": 0, "weight": 0.0}
    }
    
    for t in transactions:
        if t.bin in bin_stats:
            bin_stats[t.bin]["count"] += 1
            bin_stats[t.bin]["weight"] += t.weight
            
    # Round float parameters
    total_weight = round(total_weight, 2)
    total_carbon = round(total_carbon, 4)
    for b in bin_stats:
        bin_stats[b]["weight"] = round(bin_stats[b]["weight"], 2)
        
    return {
        "total_count": total_count,
        "total_weight": total_weight,
        "total_carbon_credits": total_carbon,
        "bin_breakdown": bin_stats
    }
