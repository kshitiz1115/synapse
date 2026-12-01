from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Company(Base):
    __tablename__ = "companies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(180), index=True)
    identity_group: Mapped[str] = mapped_column(String(48), index=True)
    gstin: Mapped[str | None] = mapped_column(String(15), index=True)
    email: Mapped[str | None] = mapped_column(String(180))
    phone: Mapped[str | None] = mapped_column(String(20))
    address: Mapped[str] = mapped_column(String(240))
    city: Mapped[str] = mapped_column(String(80), index=True)
    district: Mapped[str] = mapped_column(String(80))
    pincode: Mapped[str] = mapped_column(String(6), index=True)
    industry: Mapped[str] = mapped_column(String(80), index=True)
    annual_revenue: Mapped[float] = mapped_column(Float, default=0)
    source: Mapped[str] = mapped_column(String(80), default="Synthetic ERP export")
    is_prospect: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    is_reviewed: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    orders: Mapped[list["Order"]] = relationship(back_populates="company")
    interactions: Mapped[list["Interaction"]] = relationship(back_populates="company")
    people: Mapped[list["Person"]] = relationship(back_populates="company")


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(140))
    category: Mapped[str] = mapped_column(String(80), index=True)
    unit_price: Mapped[float] = mapped_column(Float)
    description: Mapped[str] = mapped_column(Text)


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    total: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(32))
    ordered_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    source_record_id: Mapped[str] = mapped_column(String(80))

    company: Mapped[Company] = relationship(back_populates="orders")
    product: Mapped[Product] = relationship()


class Interaction(Base):
    __tablename__ = "interactions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    event_type: Mapped[str] = mapped_column(String(60))
    detail: Mapped[str] = mapped_column(String(240))
    source_record_id: Mapped[str] = mapped_column(String(80))
    occurred_at: Mapped[datetime] = mapped_column(DateTime, index=True)

    company: Mapped[Company] = relationship(back_populates="interactions")


class Person(Base):
    __tablename__ = "people"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    full_name: Mapped[str] = mapped_column(String(140))
    job_title: Mapped[str] = mapped_column(String(100))
    email: Mapped[str | None] = mapped_column(String(180))
    phone: Mapped[str | None] = mapped_column(String(20))
    source: Mapped[str] = mapped_column(String(100))
    source_record_id: Mapped[str] = mapped_column(String(80), unique=True)
    confidence: Mapped[float] = mapped_column(Float)
    observed_at: Mapped[datetime] = mapped_column(DateTime)
    updated_at: Mapped[datetime] = mapped_column(DateTime)

    company: Mapped[Company] = relationship(back_populates="people")


class ImportRecord(Base):
    __tablename__ = "import_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    source: Mapped[str] = mapped_column(String(100), index=True)
    source_record_id: Mapped[str] = mapped_column(String(80), unique=True)
    record_type: Mapped[str] = mapped_column(String(40), default="company")
    resolution_status: Mapped[str] = mapped_column(String(32), index=True)
    payload: Mapped[dict] = mapped_column(JSONB)
    imported_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)

    company: Mapped[Company] = relationship()


class BrowsingSignal(Base):
    __tablename__ = "browsing_signals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    signal_type: Mapped[str] = mapped_column(String(40))
    source: Mapped[str] = mapped_column(String(100))
    source_record_id: Mapped[str] = mapped_column(String(80), unique=True)
    observed_at: Mapped[datetime] = mapped_column(DateTime, index=True)

    company: Mapped[Company] = relationship()
    product: Mapped[Product] = relationship()


class Evidence(Base):
    __tablename__ = "evidence"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    evidence_type: Mapped[str] = mapped_column(String(60))
    value: Mapped[str] = mapped_column(String(240))
    source: Mapped[str] = mapped_column(String(100))
    source_record_id: Mapped[str] = mapped_column(String(80))
    confidence: Mapped[float] = mapped_column(Float)
    observed_at: Mapped[datetime] = mapped_column(DateTime)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    contradictions: Mapped[list] = mapped_column(JSONB, default=list)


class MatchReview(Base):
    __tablename__ = "match_reviews"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    left_company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    right_company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    confidence: Mapped[float] = mapped_column(Float)
    signals: Mapped[list] = mapped_column(JSONB, default=list)
    contradictions: Mapped[list] = mapped_column(JSONB, default=list)
    status: Mapped[str] = mapped_column(String(24), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    decisions: Mapped[list["ReviewDecisionAudit"]] = relationship(back_populates="review")


class ReviewDecisionAudit(Base):
    __tablename__ = "review_decision_audits"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    review_id: Mapped[int] = mapped_column(ForeignKey("match_reviews.id"), index=True)
    previous_status: Mapped[str] = mapped_column(String(24))
    decision: Mapped[str] = mapped_column(String(24))
    previous_identity_group: Mapped[str | None] = mapped_column(String(48))
    resulting_identity_group: Mapped[str | None] = mapped_column(String(48))
    reviewer: Mapped[str] = mapped_column(String(80), default="local-demo")
    reason: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)

    review: Mapped[MatchReview] = relationship(back_populates="decisions")
