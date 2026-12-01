import random
from datetime import datetime, timedelta

from sqlalchemy import select

from app.database import Base, SessionLocal, engine
from app.models import (
    BrowsingSignal,
    Company,
    Evidence,
    ImportRecord,
    Interaction,
    MatchReview,
    Order,
    Person,
    Product,
)
from app.resolution import compare_records


random.seed(26)
NOW = datetime(2026, 11, 30, 12, 0)
INDUSTRIES = [
    "Manufacturing", "Healthcare", "Retail", "Logistics", "Information Technology",
    "Food & Beverage", "Construction", "Automotive",
]
CITIES = [
    ("Mumbai", "Mumbai Suburban", "400001", "27"),
    ("Pune", "Pune", "411001", "27"),
    ("Bengaluru", "Bengaluru Urban", "560001", "29"),
    ("Hyderabad", "Hyderabad", "500001", "36"),
    ("Chennai", "Chennai", "600001", "33"),
    ("Ahmedabad", "Ahmedabad", "380001", "24"),
    ("Delhi", "New Delhi", "110001", "07"),
    ("Jaipur", "Jaipur", "302001", "08"),
    ("Kolkata", "Kolkata", "700001", "19"),
    ("Kochi", "Ernakulam", "682001", "32"),
]
PRODUCTS = [
    ("Industrial sensors", "Automation", 18500, "Precision monitoring for production lines"),
    ("Control systems", "Automation", 72000, "Programmable control for industrial equipment"),
    ("Safety gloves", "Workplace safety", 850, "Certified protective equipment"),
    ("Safety helmets", "Workplace safety", 1250, "Industrial head protection"),
    ("Cloud analytics suite", "Software", 96000, "Annual operations analytics subscription"),
    ("Inventory platform", "Software", 68000, "Stock and procurement management"),
    ("Cold-chain packaging", "Packaging", 2300, "Temperature-controlled transit packaging"),
    ("Bulk packaging rolls", "Packaging", 1750, "Durable packaging for high-volume dispatch"),
    ("Fleet tracking unit", "Logistics", 12900, "GPS tracking and fleet telemetry hardware"),
    ("Warehouse scanner", "Logistics", 8400, "Barcode scanning for warehouse operations"),
    ("Water filtration unit", "Facilities", 24500, "Commercial-grade water filtration"),
    ("Energy audit service", "Facilities", 35000, "Annual energy usage review"),
]
NAME_PARTS = [
    "Aarav", "Apex", "Bluepeak", "Cedar", "Crestline", "Evergreen", "Futura",
    "Indus", "Kaveri", "Meridian", "Nexus", "Orion", "Pioneer", "Prism",
    "Quantum", "Saffron", "Triveni", "Vertex", "Westbridge", "Zenith",
]
DOMAINS = ["gmail.com", "yahoo.com", "outlook.com", "synapse-demo.in"]
DEMO_SOURCE = "Synthetic demo scenario - Apex Robotics"
CONTACT_FIRST_NAMES = ["Aarohi", "Dev", "Ishita", "Kabir", "Meera", "Neel", "Riya", "Vihaan"]
CONTACT_LAST_NAMES = ["Desai", "Iyer", "Kapoor", "Menon", "Patel", "Rao", "Shah", "Verma"]
JOB_TITLES = ["Procurement Manager", "Operations Director", "Finance Lead", "Business Owner"]


def build_company(index: int, variation: int = 0) -> dict:
    city, district, base_pin, state_code = CITIES[index % len(CITIES)]
    base = NAME_PARTS[index % len(NAME_PARTS)]
    industry = INDUSTRIES[index % len(INDUSTRIES)]
    suffixes = ["Industries Pvt Ltd", "Solutions Private Limited", "Trading Co.", "Systems Limited"]
    name = f"{base} {industry.split()[0]} {suffixes[index % len(suffixes)]}"
    email_name = re_safe(base.lower()) + str(index + 1)
    gst = f"{state_code}ABCDE{index + 10:04d}F1Z5"
    if variation:
        variants = [
            f"{base} {industry.split()[0]} Pvt. Ltd.",
            f"{base} {industry.split()[0]} Private Limited",
            f"{base} {industry.split()[0]} Industries",
            f"{base} {industry.split()[0]} Solutions",
        ]
        name = variants[(variation - 1) % len(variants)]
    return {
        "name": name,
        "identity_group": f"ORG-{index + 1:04d}" if not variation or index >= 16 else f"ORG-{index + 1:04d}",
        "gstin": gst,
        "email": f"accounts.{email_name}@{DOMAINS[index % len(DOMAINS)]}",
        "phone": f"+91 98{index % 10}{index + 1_200_000:07d}",
        "address": f"{100 + index} {['MIDC Road', 'Station Road', 'Market Lane', 'Industrial Estate'][index % 4]}, {city}",
        "city": city,
        "district": district,
        "pincode": base_pin if index % 4 else str(int(base_pin) + index % 100),
        "industry": industry,
        "annual_revenue": round(1_200_000 + (index * 173_000) % 18_000_000, 2),
        "source": ["Synthetic ERP export", "Synthetic invoice ledger", "Synthetic web enquiry"][index % 3],
        "is_prospect": index >= 85 and variation == 0,
        "updated_at": NOW - timedelta(days=index % 60),
    }


def re_safe(value: str) -> str:
    return "".join(char for char in value if char.isalnum())


def _supplemental_records(db, companies: list[Company], products: list[Product]) -> None:
    company_by_id = {company.id: company for company in companies}
    existing_people = set(db.scalars(select(Person.company_id)).all())
    people: list[Person] = []
    for company in companies:
        if company.id in existing_people:
            continue
        person_index = company.id - 101 if 101 <= company.id <= 116 else company.id - 1
        person_company_id = person_index + 1
        contact_company_id = person_company_id if person_company_id in company_by_id else company.id
        people.append(Person(
            company_id=company.id,
            full_name=(
                f"{CONTACT_FIRST_NAMES[person_index % len(CONTACT_FIRST_NAMES)]} "
                f"{CONTACT_LAST_NAMES[(person_index // 2) % len(CONTACT_LAST_NAMES)]}"
            ),
            job_title=JOB_TITLES[person_index % len(JOB_TITLES)],
            email=f"contact.{contact_company_id}@synapse-demo.in",
            phone=f"+91 88{contact_company_id % 10}{contact_company_id + 2_300_000:07d}",
            source="Synthetic CRM contact export",
            source_record_id=f"SYN-PER-{company.id:04d}",
            confidence=0.86,
            observed_at=company.updated_at,
            updated_at=company.updated_at,
        ))
    db.add_all(people)
    db.flush()

    existing_signals = set(db.scalars(select(BrowsingSignal.source_record_id)).all())
    if products:
        db.add_all([
            BrowsingSignal(
                company_id=company.id,
                product_id=products[(company.id * 7) % len(products)].id,
                signal_type=["viewed", "downloaded", "requested_quote"][company.id % 3],
                source="Synthetic web interaction",
                source_record_id=f"SYN-INT-{company.id:04d}",
                observed_at=NOW - timedelta(days=company.id % 28),
            )
            for company in companies
            if f"SYN-INT-{company.id:04d}" not in existing_signals
        ])

    existing_imports = set(db.scalars(select(ImportRecord.source_record_id)).all())
    reviews = db.scalars(select(MatchReview)).all()
    review_status: dict[int, str] = {}
    for review in reviews:
        state = "pending_review" if review.status == "pending" else "reviewed"
        review_status[review.left_company_id] = state
        review_status[review.right_company_id] = state
    db.add_all([
        ImportRecord(
            company_id=company.id,
            source=company.source,
            source_record_id=f"SYN-RAW-{company.id:04d}",
            record_type="company",
            resolution_status=review_status.get(company.id, "loaded"),
            payload={
                "name": company.name,
                "gstin": company.gstin,
                "email": company.email,
                "phone": company.phone,
                "address": company.address,
                "city": company.city,
                "district": company.district,
                "pincode": company.pincode,
                "industry": company.industry,
            },
            imported_at=company.updated_at,
        )
        for company in companies
        if f"SYN-RAW-{company.id:04d}" not in existing_imports
    ])
    db.flush()


def _refresh_pending_review_scores(db) -> None:
    for review in db.scalars(select(MatchReview).where(MatchReview.status == "pending")).all():
        left, right = db.get(Company, review.left_company_id), db.get(Company, review.right_company_id)
        if not left or not right:
            continue
        result = compare_records(
            {
                "name": left.name, "gstin": left.gstin, "email": left.email, "phone": left.phone,
                "address": left.address, "pincode": left.pincode, "industry": left.industry,
            },
            {
                "name": right.name, "gstin": right.gstin, "email": right.email, "phone": right.phone,
                "address": right.address, "pincode": right.pincode, "industry": right.industry,
            },
        )
        review.confidence = result["confidence"]
        review.signals = result["signals"]
        review.contradictions = result["contradictions"]


def _ensure_demo_scenario(db, products: list[Product]) -> list[Company]:
    specifications = [
        {
            "name": "Apex Robotics Pvt Ltd",
            "identity_group": "DEMO-APEX-001",
            "gstin": "27AAXXA0001A1Z5",
            "email": "sourcing@apexrobotics.example.test",
            "phone": "+91 90000 10001",
            "address": "Plot 14, Chakan Industrial Estate",
            "city": "Pune",
            "district": "Pune",
            "pincode": "411001",
            "industry": "Manufacturing",
            "annual_revenue": 48_500_000,
            "source": DEMO_SOURCE,
            "is_prospect": False,
            "updated_at": NOW - timedelta(days=4),
        },
        {
            "name": "Apex Robotics Private Limited",
            "identity_group": "DEMO-APEX-002",
            "gstin": "27AAXXA0002A1Z5",
            "email": "orders@apexrobotics.example.test",
            "phone": "+91 90000 10002",
            "address": "Plot 14, Chakan Industrial Estate, Phase II",
            "city": "Pune",
            "district": "Pune",
            "pincode": "411001",
            "industry": "Manufacturing",
            "annual_revenue": 39_800_000,
            "source": DEMO_SOURCE,
            "is_prospect": False,
            "updated_at": NOW - timedelta(days=9),
        },
        {
            "name": "Apex Robotics Components Pvt Ltd",
            "identity_group": "DEMO-APEX-COMPONENTS",
            "gstin": "27AAXXA0003A1Z5",
            "email": "sales@apexcomponents.example.test",
            "phone": "+91 90000 10003",
            "address": "Plot 14, Chakan Industrial Estate",
            "city": "Pune",
            "district": "Pune",
            "pincode": "411001",
            "industry": "Manufacturing",
            "annual_revenue": 26_200_000,
            "source": DEMO_SOURCE,
            "is_prospect": False,
            "updated_at": NOW - timedelta(days=6),
        },
        {
            "name": "Apex Industrial Automation Pvt Ltd",
            "identity_group": "DEMO-APEX-LEAD",
            "gstin": "27AAXXA0004A1Z5",
            "email": "enquiries@apexindustrial.example.test",
            "phone": "+91 90000 10004",
            "address": "Plot 8, Chakan Industrial Estate",
            "city": "Pune",
            "district": "Pune",
            "pincode": "411001",
            "industry": "Manufacturing",
            "annual_revenue": 29_500_000,
            "source": DEMO_SOURCE,
            "is_prospect": True,
            "updated_at": NOW - timedelta(days=2),
        },
    ]
    demo_companies = db.scalars(select(Company).where(Company.source == DEMO_SOURCE)).all()
    existing_by_name = {company.name: company for company in demo_companies}
    for specification in specifications:
        if specification["name"] not in existing_by_name:
            company = Company(**specification)
            db.add(company)
            existing_by_name[company.name] = company
    db.flush()

    required_products = {product.name: product for product in products}
    for name in ("Control systems", "Safety helmets", "Industrial sensors", "Warehouse scanner"):
        if name not in required_products:
            raise RuntimeError(f"Required Apex demo product is missing from the seed catalogue: {name}")

    apex = existing_by_name["Apex Robotics Pvt Ltd"]
    apex_fragment = existing_by_name["Apex Robotics Private Limited"]
    distinct_company = existing_by_name["Apex Robotics Components Pvt Ltd"]
    prospect = existing_by_name["Apex Industrial Automation Pvt Ltd"]

    order_specs = [
        (apex, required_products["Control systems"], 18, "SYN-DEMO-APEX-ORD-001", 11),
        (apex, required_products["Safety helmets"], 120, "SYN-DEMO-APEX-ORD-002", 25),
        (apex_fragment, required_products["Industrial sensors"], 42, "SYN-DEMO-APEX-ORD-003", 38),
    ]
    existing_order_ids = set(db.scalars(select(Order.source_record_id)).all())
    db.add_all([
        Order(
            company_id=company.id,
            product_id=product.id,
            quantity=quantity,
            total=round(quantity * product.unit_price, 2),
            status="Delivered",
            ordered_at=NOW - timedelta(days=days_ago),
            source_record_id=source_record_id,
        )
        for company, product, quantity, source_record_id, days_ago in order_specs
        if source_record_id not in existing_order_ids
    ])

    existing_interactions = set(db.scalars(select(Interaction.source_record_id)).all())
    interaction_specs = [
        (apex, "Requested a quote", "Industrial control systems expansion", "SYN-DEMO-APEX-EVT-001", 3),
        (prospect, "Viewed product catalogue", "Manufacturing automation catalogue view", "SYN-DEMO-APEX-LEAD-EVT-001", 1),
    ]
    db.add_all([
        Interaction(
            company_id=company.id,
            event_type=event_type,
            detail=detail,
            source_record_id=source_record_id,
            occurred_at=NOW - timedelta(days=days_ago),
        )
        for company, event_type, detail, source_record_id, days_ago in interaction_specs
        if source_record_id not in existing_interactions
    ])

    existing_browsing_ids = set(db.scalars(select(BrowsingSignal.source_record_id)).all())
    if "SYN-DEMO-APEX-BROWSE-001" not in existing_browsing_ids:
        db.add(BrowsingSignal(
            company_id=apex.id,
            product_id=required_products["Warehouse scanner"].id,
            signal_type="requested_quote",
            source="Synthetic demo web interaction",
            source_record_id="SYN-DEMO-APEX-BROWSE-001",
            observed_at=NOW - timedelta(days=2),
        ))

    existing_evidence_ids = set(db.scalars(select(Evidence.source_record_id)).all())
    evidence_specs = [
        (apex, "registry_identifier", apex.gstin, "SYN-DEMO-APEX-EV-001-GST", 0.99, []),
        (apex, "location", f"{apex.address}, {apex.pincode}", "SYN-DEMO-APEX-EV-001-LOC", 0.94, []),
        (
            apex_fragment,
            "registry_identifier",
            apex_fragment.gstin,
            "SYN-DEMO-APEX-EV-002-GST",
            0.78,
            ["GSTIN conflicts with SYN-DEMO-APEX-EV-001-GST"],
        ),
        (
            apex_fragment,
            "location",
            f"{apex_fragment.address}, {apex_fragment.pincode}",
            "SYN-DEMO-APEX-EV-002-LOC",
            0.86,
            [],
        ),
        (distinct_company, "registry_identifier", distinct_company.gstin, "SYN-DEMO-APEX-EV-003-GST", 0.99, []),
        (distinct_company, "location", f"{distinct_company.address}, {distinct_company.pincode}", "SYN-DEMO-APEX-EV-003-LOC", 0.92, []),
        (prospect, "registry_identifier", prospect.gstin, "SYN-DEMO-APEX-EV-004-GST", 0.99, []),
        (prospect, "location", f"{prospect.address}, {prospect.pincode}", "SYN-DEMO-APEX-EV-004-LOC", 0.90, []),
    ]
    db.add_all([
        Evidence(
            company_id=company.id,
            evidence_type=evidence_type,
            value=value,
            source=DEMO_SOURCE,
            source_record_id=source_record_id,
            confidence=confidence,
            observed_at=company.updated_at,
            updated_at=company.updated_at,
            contradictions=contradictions,
        )
        for company, evidence_type, value, source_record_id, confidence, contradictions in evidence_specs
        if source_record_id not in existing_evidence_ids
    ])
    db.flush()
    return [apex, apex_fragment, distinct_company, prospect]


def run_seed() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        existing_companies = db.scalars(select(Company).order_by(Company.id)).all()
        if existing_companies:
            products = db.scalars(select(Product).order_by(Product.id)).all()
            _ensure_demo_scenario(db, products)
            existing_companies = db.scalars(select(Company).order_by(Company.id)).all()
            _supplemental_records(db, existing_companies, products)
            _refresh_pending_review_scores(db)
            db.commit()
            print("Seed data already existed; missing synthetic and Apex demo records were added.")
            return

        products = [Product(name=name, category=category, unit_price=price, description=description)
                    for name, category, price, description in PRODUCTS]
        db.add_all(products)
        db.flush()

        companies: list[Company] = []
        for index in range(100):
            companies.append(Company(**build_company(index)))
        for index in range(20):
            duplicate = build_company(index, variation=index + 1)
            if index in (16, 17, 18, 19):
                duplicate["gstin"] = f"{CITIES[index % len(CITIES)][3]}WXYZA{index + 900:04d}E1Z5"
                duplicate["identity_group"] = f"ORG-FALSE-{index:02d}"
                duplicate["phone"] = f"+91 97{index:02d}123456"
            companies.append(Company(**duplicate))
        db.add_all(companies)
        db.flush()

        orders: list[Order] = []
        for company in companies[:85]:
            for order_index in range(2 + company.id % 5):
                product = products[(company.id * 3 + order_index * 5) % len(products)]
                quantity = 1 + (company.id + order_index) % 12
                ordered_at = NOW - timedelta(days=(company.id * 11 + order_index * 37) % 540)
                orders.append(Order(
                    company_id=company.id, product_id=product.id, quantity=quantity,
                    total=round(quantity * product.unit_price, 2),
                    status=["Delivered", "Delivered", "Processing", "Delivered"][order_index % 4],
                    ordered_at=ordered_at,
                    source_record_id=f"SYN-ORD-{company.id:04d}-{order_index + 1:02d}",
                ))
        db.add_all(orders)

        interactions: list[Interaction] = []
        evidence_rows: list[Evidence] = []
        for company in companies:
            event = ["Viewed product catalogue", "Requested a quote", "Downloaded product sheet", "Pricing page visit"][company.id % 4]
            interactions.append(Interaction(
                company_id=company.id, event_type=event, detail=f"{company.industry} buying signal",
                source_record_id=f"SYN-EVT-{company.id:04d}",
                occurred_at=NOW - timedelta(days=company.id % 28),
            ))
            evidence_rows.extend([
                Evidence(company_id=company.id, evidence_type="registry_identifier", value=company.gstin or "",
                         source=company.source, source_record_id=f"SYN-REC-{company.id:04d}",
                         confidence=0.99, observed_at=company.updated_at, updated_at=company.updated_at,
                         contradictions=[]),
                Evidence(company_id=company.id, evidence_type="location", value=f"{company.city}, {company.pincode}",
                         source="Synthetic CRM import", source_record_id=f"SYN-LOC-{company.id:04d}",
                         confidence=0.92, observed_at=company.updated_at, updated_at=company.updated_at,
                         contradictions=[]),
            ])
            if company.id % 12 == 0:
                evidence_rows.append(Evidence(
                    company_id=company.id, evidence_type="previous_location",
                    value=f"Previous registered site · {company.city}",
                    source="Synthetic legacy CRM", source_record_id=f"SYN-LOC-OLD-{company.id:04d}",
                    confidence=0.76, observed_at=NOW - timedelta(days=300),
                    updated_at=NOW - timedelta(days=285), contradictions=[],
                ))
        db.add_all(interactions + evidence_rows)
        db.flush()

        reviews: list[MatchReview] = []
        for index in range(20):
            left, right = companies[index], companies[100 + index]
            result = compare_records(
                {"name": left.name, "gstin": left.gstin, "email": left.email, "phone": left.phone,
                 "address": left.address, "pincode": left.pincode, "industry": left.industry},
                {"name": right.name, "gstin": right.gstin, "email": right.email, "phone": right.phone,
                 "address": right.address, "pincode": right.pincode, "industry": right.industry},
            )
            reviews.append(MatchReview(
                left_company_id=left.id, right_company_id=right.id, confidence=result["confidence"],
                signals=result["signals"], contradictions=result["contradictions"],
                status="approved" if result["decision"] == "high_confidence" else "pending",
            ))
        db.add_all(reviews)
        db.flush()
        _ensure_demo_scenario(db, products)
        all_companies = db.scalars(select(Company).order_by(Company.id)).all()
        _supplemental_records(db, all_companies, products)
        db.commit()
        print(f"Seeded {len(all_companies)} synthetic records, {len(orders) + 3} orders, "
              f"{len(products)} products, {len(reviews)} match candidates, "
              f"{len(all_companies)} people, and {len(all_companies)} imported source records.")


if __name__ == "__main__":
    run_seed()
