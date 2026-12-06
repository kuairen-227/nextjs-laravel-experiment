package bootstrap

import (
	"github.com/goravel/framework/contracts/database/schema"

	"goravel/database/migrations"
)

func Migrations() []schema.Migration {
	return []schema.Migration{
		&migrations.M20210101000001CreateJobsTable{},
		&migrations.M20260101000001CreateCoreTables{},
		&migrations.M20260102000001Phase2AssigneeComments{},
		&migrations.M20260103000001Phase3LabelsHistoryNotifications{},
	}
}
