-- CreateIndex
CREATE INDEX "entry_images_media_id_idx" ON "entry_images"("media_id");

-- CreateIndex
CREATE INDEX "entry_tags_tag_id_idx" ON "entry_tags"("tag_id");

-- CreateIndex
CREATE INDEX "experience_tags_tag_id_idx" ON "experience_tags"("tag_id");

-- CreateIndex
CREATE INDEX "profile_tags_tag_id_idx" ON "profile_tags"("tag_id");

-- CreateIndex
CREATE INDEX "skill_group_tags_tag_id_idx" ON "skill_group_tags"("tag_id");
