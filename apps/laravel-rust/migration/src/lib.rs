#![allow(elided_lifetimes_in_paths)]
#![allow(clippy::wildcard_imports)]
pub use sea_orm_migration::prelude::*;

mod m20261206_000001_phase1;
mod m20261206_000002_phase2;
mod m20261206_000003_phase3;

pub struct Migrator;

#[async_trait::async_trait]
impl MigratorTrait for Migrator {
    fn migrations() -> Vec<Box<dyn MigrationTrait>> {
        vec![
            Box::new(m20261206_000001_phase1::Migration),
            Box::new(m20261206_000002_phase2::Migration),
            Box::new(m20261206_000003_phase3::Migration),
            // inject-above (do not remove this comment)
        ]
    }
}
