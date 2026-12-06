use loco_rs::prelude::*;

use crate::fixtures;

/// `cargo run -- task reset_fixture phase:2`
/// Empties every table and loads the common fixture of the given phase.
pub struct ResetFixture;

#[async_trait]
impl Task for ResetFixture {
    fn task(&self) -> TaskInfo {
        TaskInfo {
            name: "reset_fixture".to_string(),
            detail: "Truncate all tables and load the common fixture. Usage: reset_fixture phase:1|2|3"
                .to_string(),
        }
    }

    async fn run(&self, ctx: &AppContext, vars: &task::Vars) -> Result<()> {
        let phase: u8 = vars
            .cli_arg("phase")
            
            .unwrap_or("1")
            .parse()
            .map_err(|_| Error::string("phase must be 1, 2 or 3"))?;
        if !(1..=3).contains(&phase) {
            return Err(Error::string("phase must be 1, 2 or 3"));
        }
        let pool = ctx.db.get_postgres_connection_pool();
        fixtures::truncate_all(pool)
            .await
            .map_err(|e| Error::string(&e.to_string()))?;
        fixtures::load(pool, phase)
            .await
            .map_err(|e| Error::string(&e.to_string()))?;
        tracing::info!(phase, "fixture loaded");
        Ok(())
    }
}
